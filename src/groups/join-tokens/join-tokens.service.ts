import crypto from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, EntityManager, QueryFailedError, Repository } from 'typeorm';

import { SessionService, type SessionSubject } from '../../auth/session/session.service';
import { EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH } from '../../constants/database-entity-constants';
import { EDUCATION_SCHEMA, GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';
import {
  ENROLL_RESULT_GROUP_NOT_FOUND,
  ENROLL_RESULT_NOT_AUTHORIZED,
} from '../../constants/group-enroll-api-constants';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../../constants/group-api-constants';
import {
  JOIN_TOKEN_BYTE_LENGTH,
  JOIN_TOKEN_GENERATION_ATTEMPTS,
  JOIN_TOKEN_MAX_ACTIVE_PER_GROUP,
  JOIN_TOKEN_MIN_MAX_USES,
  JOIN_TOKEN_MINUTE_MS,
  JOIN_TOKEN_PARAM_PATTERN,
  JOIN_TOKEN_TTL_DEFAULT_MINUTES,
  JOIN_TOKEN_TTL_MAX_MINUTES,
  JOIN_TOKEN_TTL_MIN_MINUTES,
} from '../../constants/join-token-constants';
import { STUDENT_ROLE_NAME } from '../../constants/role-name-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { GroupJoinTokenEntity } from '../../database/entities/group-join-token.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { UserRolesService } from '../../user-roles/user-roles-service';
import { formatLecturerDisplay } from '../../utils/lecturer-display.util';
import { GroupAuthorizationService } from '../group-authorization.service';
import { GroupsEnrollmentService } from '../groups-enrollment-service';
import { CreateJoinTokenDto } from './create-join-token.dto';
import {
  type JoinConfirmBody,
  type JoinPreviewBody,
  type JoinTokenFailureCode,
  type JoinTokenListItem,
  type JoinTokenTeacherBody,
  JOIN_TOKEN_CODE_ALREADY_MEMBER,
  JOIN_TOKEN_CODE_ENROLLED,
  JOIN_TOKEN_CODE_READY,
  httpStatusForJoinTokenFailure,
  resolveJoinTokenStatus,
} from './join-token.types';

const JOIN_TOKEN_TABLE = `${EDUCATION_SCHEMA}.group_join_tokens`;
const ENROLLMENT_TABLE = `${GAMIFICATION_SCHEMA}.enrollments`;

const LOCK_JOIN_TOKEN_SQL = `
SELECT id
FROM ${JOIN_TOKEN_TABLE}
WHERE id = $1
FOR UPDATE
`;

const CLAIM_JOIN_TOKEN_SQL = `
UPDATE ${JOIN_TOKEN_TABLE}
SET use_count = use_count + 1
WHERE id = $1
  AND revoked_at IS NULL
  AND (expires_at IS NULL OR expires_at > NOW())
  AND (max_uses IS NULL OR use_count < max_uses)
  AND NOT EXISTS (
    SELECT 1
    FROM ${ENROLLMENT_TABLE} AS enrollment
    WHERE enrollment.group_id = ${JOIN_TOKEN_TABLE}.group_id
      AND enrollment.student_account_id = $2
  )
RETURNING id
`;

const RELEASE_JOIN_TOKEN_SQL = `
UPDATE ${JOIN_TOKEN_TABLE}
SET use_count = GREATEST(use_count - 1, 0)
WHERE id = $1
`;

type IdRow = { id: number };

type OpenedJoin = {
  token: GroupJoinTokenEntity;
  studentAccountId: number;
  preview: JoinPreviewBody;
  alreadyMember: boolean;
};

type ClaimOutcome =
  | { kind: 'missing' }
  | { kind: 'unclaimed' }
  | { kind: 'failed'; enrollmentId: number }
  | { kind: 'enrolled'; enrollmentId: number };

function isPostgresUniqueViolation(err: unknown): err is QueryFailedError & {
  readonly driverError: { readonly code?: string };
} {
  return (
    err instanceof QueryFailedError &&
    typeof err.driverError === 'object' &&
    err.driverError !== null &&
    'code' in err.driverError &&
    err.driverError.code === '23505'
  );
}

/**
 * QR join tokens: teacher issue/list/revoke, student preview/confirm.
 * Confirm reuses {@link GroupsEnrollmentService.enrollStudentById}. The token string is never logged.
 */
@Injectable()
export class JoinTokensService {
  private readonly logger = new Logger(JoinTokensService.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    private readonly groupAuthorization: GroupAuthorizationService,
    private readonly groupsEnrollmentService: GroupsEnrollmentService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(GroupJoinTokenEntity)
    private readonly joinTokenRepository: Repository<GroupJoinTokenEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
  ) {}

  async create(req: Request, groupId: number, dto: CreateJoinTokenDto): Promise<JoinTokenTeacherBody> {
    const createdByAccountId = await this.groupAuthorization.assertLecturerOwnsGroupFromRequest(req, groupId);
    const ttlMinutes = this.resolveTtlMinutes(dto.ttlMinutes);
    const maxUses = this.resolveMaxUses(dto.maxUses);
    const label = this.resolveLabel(dto.label);
    const asOf = new Date();
    const activeCount = await this.countActiveTokens(groupId, asOf);
    if (activeCount >= JOIN_TOKEN_MAX_ACTIVE_PER_GROUP) {
      throw new ConflictException(
        `Active join token limit of ${JOIN_TOKEN_MAX_ACTIVE_PER_GROUP} reached for this group`,
      );
    }
    const expiresAt =
      ttlMinutes === null ? null : new Date(asOf.getTime() + ttlMinutes * JOIN_TOKEN_MINUTE_MS);

    for (let attempt = 0; attempt < JOIN_TOKEN_GENERATION_ATTEMPTS; attempt += 1) {
      const token = crypto.randomBytes(JOIN_TOKEN_BYTE_LENGTH).toString('base64url');
      const entity = this.joinTokenRepository.create({
        groupId,
        token,
        label,
        createdByAccountId,
        expiresAt,
        maxUses,
        useCount: 0,
        revokedAt: null,
      });
      try {
        const saved = await this.joinTokenRepository.save(entity);
        this.logger.log(`Join token id=${saved.id} created for group ${groupId}`);
        return this.toCreated(saved);
      } catch (err: unknown) {
        if (!isPostgresUniqueViolation(err)) {
          throw err;
        }
        this.logger.warn(
          `Join token collision for group ${groupId} (attempt ${attempt + 1}/${JOIN_TOKEN_GENERATION_ATTEMPTS})`,
        );
      }
    }
    throw new ConflictException('Could not generate a unique join token');
  }

  async list(req: Request, groupId: number): Promise<JoinTokenListItem[]> {
    await this.groupAuthorization.assertLecturerOwnsGroupFromRequest(req, groupId);
    const rows = await this.joinTokenRepository.find({
      where: { groupId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const asOf = new Date();
    return rows.map((row) => this.toListItem(row, asOf));
  }

  async revoke(req: Request, groupId: number, tokenId: number): Promise<void> {
    await this.groupAuthorization.assertLecturerOwnsGroupFromRequest(req, groupId);
    const row = await this.joinTokenRepository.findOne({ where: { id: tokenId, groupId } });
    if (row === null) {
      throw this.failure('not_found');
    }
    if (row.revokedAt !== null) {
      return;
    }
    row.revokedAt = new Date();
    await this.joinTokenRepository.save(row);
    this.logger.log(`Join token id=${row.id} revoked for group ${groupId}`);
  }

  async preview(req: Request, rawToken: string): Promise<JoinPreviewBody> {
    const opened = await this.openJoin(req, rawToken);
    return opened.preview;
  }

  async confirm(req: Request, rawToken: string): Promise<JoinConfirmBody> {
    const opened = await this.openJoin(req, rawToken);
    if (opened.alreadyMember) {
      return opened.preview;
    }
    const outcome = await this.claimAndEnroll(opened.token, opened.studentAccountId);
    if (outcome.kind === 'enrolled') {
      this.logger.log(
        `Join token id=${opened.token.id} confirmed for account ${opened.studentAccountId}`,
      );
      return {
        code: JOIN_TOKEN_CODE_ENROLLED,
        groupId: opened.token.groupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
        enrollmentId: outcome.enrollmentId,
      };
    }
    if (outcome.kind === 'failed') {
      this.mapNegativeEnrollment(outcome.enrollmentId);
    }
    if (outcome.kind === 'missing') {
      throw this.failure('not_found');
    }
    return this.afterUnclaimed(opened);
  }

  private async openJoin(req: Request, rawToken: string): Promise<OpenedJoin> {
    const subject = await this.requireSession(req);
    this.assertTokenParam(rawToken);
    const token = await this.joinTokenRepository.findOne({ where: { token: rawToken } });
    if (token === null) {
      throw this.failure('not_found');
    }
    const studentAccountId = await this.requireStudentAccount(subject);
    const group = await this.requireGroup(token.groupId);
    const sameOrganization = await this.groupsEnrollmentService.groupBelongsToStudentOrganization(
      token.groupId,
      studentAccountId,
    );
    if (!sameOrganization) {
      throw this.failure('wrong_organization');
    }
    const status = resolveJoinTokenStatus(token, new Date());
    if (status !== 'active') {
      throw this.failure(status);
    }
    const enrollment = await this.enrollmentRepository.findOne({
      where: { groupId: token.groupId, studentAccountId },
      select: ['id'],
    });
    const lecturerName = await this.lecturerName(group.teacherAccountId);
    return {
      token,
      studentAccountId,
      alreadyMember: enrollment !== null,
      preview: this.previewBody(
        enrollment === null ? JOIN_TOKEN_CODE_READY : JOIN_TOKEN_CODE_ALREADY_MEMBER,
        token,
        group.name,
        lecturerName,
      ),
    };
  }

  private async claimAndEnroll(token: GroupJoinTokenEntity, studentAccountId: number): Promise<ClaimOutcome> {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const locked = (await manager.query(LOCK_JOIN_TOKEN_SQL, [token.id])) as IdRow[];
      if (locked.length === 0) {
        return { kind: 'missing' };
      }
      const claimed = (await manager.query(CLAIM_JOIN_TOKEN_SQL, [token.id, studentAccountId])) as IdRow[];
      if (claimed.length === 0) {
        return { kind: 'unclaimed' };
      }
      const enrolled = await this.groupsEnrollmentService.enrollStudentById(studentAccountId, token.groupId);
      if (enrolled.enrollmentId <= 0) {
        await manager.query(RELEASE_JOIN_TOKEN_SQL, [token.id]);
        this.logger.error(
          `Join token id=${token.id} enrollment returned ${enrolled.enrollmentId}; use released`,
        );
        return { kind: 'failed', enrollmentId: enrolled.enrollmentId };
      }
      return { kind: 'enrolled', enrollmentId: enrolled.enrollmentId };
    });
  }

  private async afterUnclaimed(opened: OpenedJoin): Promise<JoinPreviewBody> {
    const fresh = await this.joinTokenRepository.findOne({ where: { id: opened.token.id } });
    if (fresh === null) {
      throw this.failure('not_found');
    }
    const status = resolveJoinTokenStatus(fresh, new Date());
    if (status !== 'active') {
      throw this.failure(status);
    }
    const enrollment = await this.enrollmentRepository.findOne({
      where: { groupId: fresh.groupId, studentAccountId: opened.studentAccountId },
      select: ['id'],
    });
    if (enrollment !== null) {
      return { ...opened.preview, code: JOIN_TOKEN_CODE_ALREADY_MEMBER };
    }
    throw new ConflictException('Join token could not be claimed');
  }

  private mapNegativeEnrollment(enrollmentId: number): never {
    if (enrollmentId === ENROLL_RESULT_NOT_AUTHORIZED) {
      throw this.failure('not_student');
    }
    if (enrollmentId === ENROLL_RESULT_GROUP_NOT_FOUND) {
      throw this.failure('wrong_organization');
    }
    throw new InternalServerErrorException('Enrollment failed');
  }

  private async countActiveTokens(groupId: number, asOf: Date): Promise<number> {
    return this.joinTokenRepository
      .createQueryBuilder('token')
      .where('token.group_id = :groupId', { groupId })
      .andWhere('token.revoked_at IS NULL')
      .andWhere('(token.max_uses IS NULL OR token.use_count < token.max_uses)')
      .andWhere('(token.expires_at IS NULL OR token.expires_at > :asOf)', { asOf })
      .getCount();
  }

  private resolveTtlMinutes(value: number | null | undefined): number | null {
    if (value === undefined) {
      return JOIN_TOKEN_TTL_DEFAULT_MINUTES;
    }
    if (value === null) {
      return null;
    }
    if (!this.isTtlMinutes(value)) {
      throw new BadRequestException(
        `ttlMinutes must be an integer from ${JOIN_TOKEN_TTL_MIN_MINUTES} to ${JOIN_TOKEN_TTL_MAX_MINUTES}, or null for no expiry`,
      );
    }
    return value;
  }

  private isTtlMinutes(value: unknown): value is number {
    return (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= JOIN_TOKEN_TTL_MIN_MINUTES &&
      value <= JOIN_TOKEN_TTL_MAX_MINUTES
    );
  }

  private resolveMaxUses(value: number | null | undefined): number | null {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < JOIN_TOKEN_MIN_MAX_USES) {
      throw new BadRequestException('maxUses must be a positive integer or null');
    }
    return value;
  }

  private resolveLabel(value: string | undefined): string | null {
    if (value === undefined) {
      return null;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException('label must be a string');
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    if (trimmed.length > EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH) {
      throw new BadRequestException(
        `label must be at most ${EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH} characters`,
      );
    }
    return trimmed;
  }

  private async requireSession(req: Request): Promise<SessionSubject> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (subject === null) {
      throw new UnauthorizedException('Not authorized');
    }
    return subject;
  }

  private assertTokenParam(rawToken: string): void {
    if (!JOIN_TOKEN_PARAM_PATTERN.test(rawToken)) {
      throw this.failure('not_found');
    }
  }

  private async requireStudentAccount(subject: SessionSubject): Promise<number> {
    if (subject.organizationId === null) {
      throw this.failure('not_student');
    }
    const studentAccountId = await this.userRolesService.findAccountIdForRoleInOrganization(
      subject.userId,
      subject.organizationId,
      STUDENT_ROLE_NAME,
    );
    if (studentAccountId === null) {
      throw this.failure('not_student');
    }
    return studentAccountId;
  }

  private async requireGroup(groupId: number): Promise<Pick<GroupEntity, 'id' | 'name' | 'teacherAccountId'>> {
    const group = await this.groupRepository.findOne({
      where: { id: groupId },
      select: ['id', 'name', 'teacherAccountId'],
    });
    if (group === null) {
      throw this.failure('not_found');
    }
    return group;
  }

  private async lecturerName(teacherAccountId: number): Promise<string> {
    const account = await this.accountRepository.findOne({
      where: { id: teacherAccountId },
      select: ['id', 'userId'],
    });
    if (account === null) {
      return '';
    }
    const user = await this.userRepository.findOne({
      where: { id: account.userId },
      select: ['id', 'name', 'surname', 'nickname', 'showNickname'],
    });
    if (user === null) {
      return '';
    }
    return formatLecturerDisplay(user.nickname, user.name, user.surname, user.showNickname);
  }

  private previewBody(
    code: JoinPreviewBody['code'],
    token: GroupJoinTokenEntity,
    groupName: string,
    lecturerName: string,
  ): JoinPreviewBody {
    return {
      code,
      group: {
        id: token.groupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
        name: groupName,
        lecturerName,
      },
      expiresAt: token.expiresAt === null ? null : token.expiresAt.toISOString(),
    };
  }

  private toCreated(entity: GroupJoinTokenEntity): JoinTokenTeacherBody {
    return {
      id: entity.id,
      token: entity.token,
      expiresAt: entity.expiresAt === null ? null : entity.expiresAt.toISOString(),
      neverExpires: entity.expiresAt === null,
      maxUses: entity.maxUses,
      useCount: entity.useCount,
      label: entity.label,
      createdAt: entity.createdAt.toISOString(),
    };
  }

  private toListItem(entity: GroupJoinTokenEntity, asOf: Date): JoinTokenListItem {
    return {
      ...this.toCreated(entity),
      status: resolveJoinTokenStatus(entity, asOf),
    };
  }

  private failure(code: JoinTokenFailureCode): HttpException {
    return new HttpException({ code }, httpStatusForJoinTokenFailure(code));
  }
}
