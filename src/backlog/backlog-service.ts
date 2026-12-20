import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager, In } from 'typeorm';
import type { Request } from 'express';

import { BacklogEntity } from '../database/entities/backlog.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { AccountEntity } from '../database/entities/account.entity';
import { UserEntity } from '../database/entities/user.entity';
import { SessionService } from '../auth/session/session.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../constants/role-name-constants';
import { toInternalGroupId } from '../constants/group-api-constants';
import {
  BacklogEventType,
  BacklogPayload,
  serializeBacklogPayload,
} from './backlog-payload';
import { ORGANIZATION_LOG_INBOX_KIND_BY_TYPE } from '../constants/organization-log-constants';
import { OrganizationLogService } from '../organization-log/organization-log.service';
import { GroupStatisticsCacheService } from '../groups/statistics/group-statistics-cache.service';

export interface BacklogItemResponse {
  id: number;
  type: string;
  date: string;
  value: string | null;
  accountId: number;
  isRead: boolean;
  studentNickname?: string | null;
  studentName?: string | null;
  studentSurname?: string | null;
}

type StudentBacklogIdentity = {
  studentNickname?: string;
  studentName?: string;
  studentSurname?: string;
};

export type { BacklogEventType };

const LECTURER_ACTIVITY_TYPES: BacklogEventType[] = [
  'STUDENT_JOINED',
  'STUDENT_INITIAL_RANK_ASSIGNED',
  'STUDENT_BADGE_GRANTED',
  'STUDENT_BADGE_REVOKED',
  'SHOP_PURCHASE',
  'ITEM_USED',
  'RANKING_LECTURER_STARTED',
  'RANKING_LECTURER_PODIUM_REACHED',
  'RANKING_LECTURER_FINISHED',
];

export interface StudentHistoryResponse {
  items: BacklogItemResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  category: StudentHistoryCategory;
}

export type StudentHistoryCategory =
  | 'all'
  | 'ranks'
  | 'badges'
  | 'activities'
  | 'shop'
  | 'rankings'
  | 'economy';

export const STUDENT_HISTORY_CATEGORIES: readonly StudentHistoryCategory[] = [
  'all',
  'ranks',
  'badges',
  'activities',
  'shop',
  'rankings',
  'economy',
];

const STUDENT_HISTORY_TYPES: BacklogEventType[] = [
  'STUDENT_JOINED',
  'INITIAL_RANK_ASSIGNED',
  'RANK_UP',
  'BADGE_EARNED',
  'STUDENT_BADGE_REVOKED',
  'ACTIVITY_COMPLETED',
  'STAGE_COMPLETED',
  'SHOP_PURCHASE',
  'ITEM_USED',
  'CURRENCY_ADDED',
  'LIVES_CHANGED',
  'RANKING_PODIUM_REACHED',
  'RANKING_REWARD_GRANTED',
];

const STUDENT_HISTORY_TYPES_BY_CATEGORY: Record<StudentHistoryCategory, BacklogEventType[]> = {
  all: STUDENT_HISTORY_TYPES,
  ranks: ['INITIAL_RANK_ASSIGNED', 'RANK_UP'],
  badges: ['BADGE_EARNED', 'STUDENT_BADGE_REVOKED'],
  activities: ['ACTIVITY_COMPLETED', 'STAGE_COMPLETED'],
  shop: ['SHOP_PURCHASE', 'ITEM_USED'],
  rankings: ['RANKING_PODIUM_REACHED', 'RANKING_REWARD_GRANTED'],
  economy: ['CURRENCY_ADDED', 'LIVES_CHANGED', 'STUDENT_JOINED'],
};

const STUDENT_NOTIFICATION_TYPES: BacklogEventType[] = [
  'STAGE_ADDED',
  'BADGE_ADDED',
  'RANK_ADDED',
  'SHOP_ITEM_ADDED',
  'LIVES_SYSTEM_CHANGED',
  'SHOP_STATUS_CHANGED',
  'POST_ADDED',
  'INITIAL_RANK_ASSIGNED',
  'RANK_UP',
  'BADGE_EARNED',
  'ACTIVITY_COMPLETED',
  'LIVES_CHANGED',
  'CURRENCY_ADDED',
  'RANKING_CREATED',
  'RANKING_UPCOMING',
  'RANKING_STARTED',
  'RANKING_ENDING_SOON',
  'RANKING_PODIUM_REACHED',
  'RANKING_FINISHED',
  'RANKING_REWARD_GRANTED',
  'RANKING_CANCELLED',
];

@Injectable()
export class BacklogService {
  constructor(
    @InjectRepository(BacklogEntity)
    private readonly backlogRepository: Repository<BacklogEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    @Optional() private readonly organizationLogService?: OrganizationLogService,
    @Optional() private readonly groupStatisticsCache?: GroupStatisticsCacheService) {}

  async logEvent(
    internalGroupId: number,
    accountId: number,
    type: BacklogEventType,
    value: BacklogPayload | string | null = null,
    manager?: EntityManager,
  ): Promise<BacklogEntity> {
    const payloadObject = this.readPlainPayloadObject(value);
    const existingIdentity = payloadObject ? this.extractStudentIdentity(payloadObject) : {};
    const identity = typeof value === 'string'
      ? existingIdentity
      : await this.completeStudentIdentity(accountId, existingIdentity, manager);
    const payloadToLog = this.mergeIdentityIntoPayload(value, identity);
    const repo = manager ? manager.getRepository(BacklogEntity) : this.backlogRepository;
    const entry = repo.create({
      groupId: internalGroupId,
      accountId,
      type,
      date: new Date(),
      value: serializeBacklogPayload(payloadToLog),
    });
    const saved = await repo.save(entry);
    const archiveKind = ORGANIZATION_LOG_INBOX_KIND_BY_TYPE[type];
    if (archiveKind !== undefined && this.organizationLogService) {
      const detail = typeof payloadToLog === 'object' && payloadToLog !== null && !Array.isArray(payloadToLog)
        ? payloadToLog
        : null;
      await this.organizationLogService.recordForGroup({
        groupId: internalGroupId,
        kind: archiveKind,
        actorAccountId: accountId,
        detail,
        manager,
      });
    }
    this.groupStatisticsCache?.invalidateGroup(internalGroupId);
    return saved;
  }

  async notifyEnrolledStudents(
    internalGroupId: number,
    type: BacklogEventType,
    payload: BacklogPayload,
    manager?: EntityManager,
  ): Promise<void> {
    const enrollmentRepo = manager
      ? manager.getRepository(EnrollmentEntity)
      : this.enrollmentRepository;
    const enrollments = await enrollmentRepo.find({
      where: { groupId: internalGroupId },
      select: ['studentAccountId'],
    });

    const studentAccountIds = Array.from(
      new Set(
        enrollments
          .map((e) => e.studentAccountId)
          .filter((id): id is number => id != null),
      ),
    );

    const archiveKind = ORGANIZATION_LOG_INBOX_KIND_BY_TYPE[type];
    if (archiveKind !== undefined && this.organizationLogService) {
      await this.organizationLogService.recordForGroup({
        groupId: internalGroupId,
        kind: archiveKind,
        actorAccountId: null,
        detail: payload,
        manager,
      });
    }
    if (studentAccountIds.length === 0) {
      return;
    }

    const repo = manager ? manager.getRepository(BacklogEntity) : this.backlogRepository;
    const serializedPayload = serializeBacklogPayload(payload);
    const now = new Date();

    const entries = studentAccountIds.map((studentAccountId) =>
      repo.create({
        groupId: internalGroupId,
        accountId: studentAccountId,
        type,
        date: now,
        value: serializedPayload,
        isRead: false,
      }),
    );

    await repo.save(entries, { chunk: 100 });
    this.groupStatisticsCache?.invalidateGroup(internalGroupId);
  }

  async getStudentBacklog(
    req: Request,
    publicGroupId: number,
    take: number,
    skip: number,
  ): Promise<BacklogItemResponse[] | { error: string }> {
    const access = await this.assertEnrolledStudent(req, publicGroupId);
    if ('error' in access) {
      return access;
    }

    return this.fetchGroupEntries(
      access.internalGroupId,
      take,
      skip,
      STUDENT_NOTIFICATION_TYPES,
      access.studentAccountId,
    );
  }

  async getMyStudentHistory(
    req: Request,
    publicGroupId: number,
    page: number,
    limit: number,
    categoryRaw?: string,
  ): Promise<StudentHistoryResponse | { error: string }> {
    const access = await this.assertEnrolledStudent(req, publicGroupId);
    if ('error' in access) {
      return access;
    }

    return this.fetchStudentHistory(access.internalGroupId, access.studentAccountId, page, limit, categoryRaw);
  }

  async getStudentHistoryForLecturer(
    req: Request,
    publicGroupId: number,
    studentAccountId: number,
    page: number,
    limit: number,
    categoryRaw?: string,
  ): Promise<StudentHistoryResponse | { error: string }> {
    const access = await this.assertLecturerGroupAccess(req, publicGroupId);
    if ('error' in access) {
      return access;
    }

    return this.fetchStudentHistory(access.internalGroupId, studentAccountId, page, limit, categoryRaw);
  }

  private normalizeHistoryCategory(raw?: string): StudentHistoryCategory {
    if (typeof raw === 'string') {
      const lowered = raw.trim().toLowerCase() as StudentHistoryCategory;
      if ((STUDENT_HISTORY_CATEGORIES as readonly string[]).includes(lowered)) {
        return lowered;
      }
    }
    return 'all';
  }

  private async fetchStudentHistory(
    internalGroupId: number,
    studentAccountId: number,
    pageRaw: number,
    limitRaw: number,
    categoryRaw?: string,
  ): Promise<StudentHistoryResponse> {
    const category = this.normalizeHistoryCategory(categoryRaw);
    const types = STUDENT_HISTORY_TYPES_BY_CATEGORY[category];
    const limit = Math.max(1, Math.min(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 15, 100));
    const requestedPage = Math.max(1, Number.isFinite(pageRaw) ? Math.floor(pageRaw) : 1);

    const where = this.buildListFilter(internalGroupId, types, studentAccountId);
    const total = await this.backlogRepository.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(requestedPage, totalPages);
    const skip = (page - 1) * limit;

    const entries = await this.backlogRepository.find({
      where,
      order: { date: 'DESC', id: 'DESC' },
      take: limit,
      skip,
    });

    const items: BacklogItemResponse[] = entries.map((entry) => ({
      id: entry.id,
      type: entry.type ?? 'UNKNOWN',
      date: entry.date?.toISOString() ?? new Date().toISOString(),
      value: entry.value,
      accountId: entry.accountId ?? 0,
      isRead: entry.isRead ?? false,
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages,
      category,
    };
  }

  async getGroupBacklog(
    req: Request,
    publicGroupId: number,
    take: number,
    skip: number,
  ): Promise<BacklogItemResponse[] | { error: string }> {
    const access = await this.assertLecturerGroupAccess(req, publicGroupId);
    if ('error' in access) {
      return access;
    }
    const items = await this.fetchGroupEntries(access.internalGroupId, take, skip, LECTURER_ACTIVITY_TYPES);
    return this.enrichLecturerBacklogItems(items);
  }

  async getUnreadCount(
    req: Request,
    publicGroupId: number,
  ): Promise<{ count: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) {
      return { error: 'Forbidden: No role found' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    if (primaryRole === STUDENT_ROLE_NAME) {
      const access = await this.assertEnrolledStudent(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const count = await this.backlogRepository.count({
        where: {
          groupId: internalGroupId,
          isRead: false,
          type: In(STUDENT_NOTIFICATION_TYPES),
          accountId: access.studentAccountId,
        },
      });

      return { count };
    }

    const access = await this.assertLecturerGroupAccess(req, publicGroupId);
    if ('error' in access) {
      return access;
    }

    const count = await this.backlogRepository.count({
      where: {
        groupId: internalGroupId,
        isRead: false,
        type: In(LECTURER_ACTIVITY_TYPES),
      },
    });

    return { count };
  }

  async getBacklogCount(
    req: Request,
    publicGroupId: number,
  ): Promise<{ count: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) {
      return { error: 'Forbidden: No role found' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    if (primaryRole === STUDENT_ROLE_NAME) {
      const access = await this.assertEnrolledStudent(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const count = await this.backlogRepository.count({
        where: this.buildListFilter(
          internalGroupId,
          STUDENT_NOTIFICATION_TYPES,
          access.studentAccountId,
        ),
      });

      return { count };
    }

    const access = await this.assertLecturerGroupAccess(req, publicGroupId);
    if ('error' in access) {
      return access;
    }

    const count = await this.backlogRepository.count({
      where: this.buildListFilter(internalGroupId, LECTURER_ACTIVITY_TYPES),
    });

    return { count };
  }

  async markAllAsRead(
    req: Request,
    publicGroupId: number,
  ): Promise<{ updated: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) {
      return { error: 'Forbidden: No role found' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    if (primaryRole === STUDENT_ROLE_NAME) {
      const access = await this.assertEnrolledStudent(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const result = await this.backlogRepository.update(
        {
          ...this.buildListFilter(
            internalGroupId,
            STUDENT_NOTIFICATION_TYPES,
            access.studentAccountId,
          ),
          isRead: false,
        },
        { isRead: true },
      );

      return { updated: result.affected ?? 0 };
    }

    if (
      primaryRole === LECTURER_ROLE_NAME
      || primaryRole === ADMINISTRATOR_ROLE_NAME
      || primaryRole === SUPER_ROLE_NAME
    ) {
      const access = await this.assertLecturerGroupAccess(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const result = await this.backlogRepository.update(
        {
          ...this.buildListFilter(internalGroupId, LECTURER_ACTIVITY_TYPES),
          isRead: false,
        },
        { isRead: true },
      );

      return { updated: result.affected ?? 0 };
    }

    return { error: 'Forbidden: Role not authorized' };
  }

  async markAsRead(
    req: Request,
    publicGroupId: number,
    backlogId: number,
  ): Promise<{ updated: boolean } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) return { error: 'Unauthorized' };

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) return { error: 'Forbidden: No role found' };

    if (primaryRole === SUPER_ROLE_NAME) {
      const result = await this.backlogRepository.update(
        { id: backlogId, groupId: internalGroupId },
        { isRead: true },
      );
      return { updated: result.affected ? result.affected > 0 : false };
    }

    if (primaryRole === STUDENT_ROLE_NAME) {
      const access = await this.assertEnrolledStudent(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const result = await this.backlogRepository.update(
        { id: backlogId, groupId: internalGroupId, accountId: access.studentAccountId },
        { isRead: true },
      );
      return { updated: result.affected ? result.affected > 0 : false };
    }

    if (primaryRole === LECTURER_ROLE_NAME || primaryRole === ADMINISTRATOR_ROLE_NAME) {
      const access = await this.assertLecturerGroupAccess(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const result = await this.backlogRepository.update(
        { id: backlogId, groupId: internalGroupId },
        { isRead: true },
      );
      return { updated: result.affected ? result.affected > 0 : false };
    }

    return { error: 'Forbidden: Role not authorized' };
  }

  async clearBacklog(
    req: Request,
    publicGroupId: number,
    excludeItemUses?: boolean,
  ): Promise<{ deleted: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) {
      return { error: 'Forbidden: No role found' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    if (primaryRole === STUDENT_ROLE_NAME) {
      const access = await this.assertEnrolledStudent(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const result = await this.backlogRepository.delete(
        this.buildListFilter(
          internalGroupId,
          STUDENT_NOTIFICATION_TYPES,
          access.studentAccountId,
        ),
      );

      return { deleted: result.affected ?? 0 };
    }

    if (
      primaryRole === LECTURER_ROLE_NAME ||
      primaryRole === ADMINISTRATOR_ROLE_NAME ||
      primaryRole === SUPER_ROLE_NAME
    ) {
      const access = await this.assertLecturerGroupAccess(req, publicGroupId);
      if ('error' in access) {
        return access;
      }

      const activityTypes = excludeItemUses
        ? LECTURER_ACTIVITY_TYPES.filter((type) => type !== 'ITEM_USED')
        : LECTURER_ACTIVITY_TYPES;

      const result = await this.backlogRepository.delete(
        this.buildListFilter(internalGroupId, activityTypes),
      );

      return { deleted: result.affected ?? 0 };
    }

    return { error: 'Forbidden: Role not authorized' };
  }

  private readPlainPayloadObject(value: unknown): BacklogPayload | null {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as BacklogPayload;
    }
    return null;
  }

  private readNonEmptyString(value: unknown): string | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  private extractStudentIdentity(payload: BacklogPayload): StudentBacklogIdentity {
    const studentNickname = this.readNonEmptyString(payload.studentNickname) ?? this.readNonEmptyString(payload.nickname);
    const studentName = this.readNonEmptyString(payload.studentName) ?? this.readNonEmptyString(payload.firstName);
    const studentSurname = this.readNonEmptyString(payload.studentSurname) ?? this.readNonEmptyString(payload.lastName);
    return {
      ...(studentNickname ? { studentNickname } : {}),
      ...(studentName ? { studentName } : {}),
      ...(studentSurname ? { studentSurname } : {}),
    };
  }

  private async completeStudentIdentity(
    accountId: number,
    existing: StudentBacklogIdentity,
    manager?: EntityManager,
  ): Promise<StudentBacklogIdentity> {
    if (existing.studentNickname && existing.studentName && existing.studentSurname) {
      return existing;
    }
    try {
      const accountRepo = manager ? manager.getRepository(AccountEntity) : this.accountRepository;
      const userRepo = manager ? manager.getRepository(UserEntity) : this.userRepository;
      const account = await accountRepo.findOne({ where: { id: accountId }, select: ['userId'] });
      if (account?.userId == null) {
        return existing;
      }
      const user = await userRepo.findOne({ where: { id: account.userId }, select: ['nickname', 'name', 'surname'] });
      if (!user) {
        return existing;
      }
      return this.mergeStudentIdentities(existing, this.mapUserToIdentity(user));
    } catch {
      return existing;
    }
  }

  private mapUserToIdentity(user: Pick<UserEntity, 'nickname' | 'name' | 'surname'>): StudentBacklogIdentity {
    const studentNickname = this.readNonEmptyString(user.nickname);
    const studentName = this.readNonEmptyString(user.name);
    const studentSurname = this.readNonEmptyString(user.surname);
    return {
      ...(studentNickname ? { studentNickname } : {}),
      ...(studentName ? { studentName } : {}),
      ...(studentSurname ? { studentSurname } : {}),
    };
  }

  private mergeStudentIdentities(
    primary: StudentBacklogIdentity,
    fallback: StudentBacklogIdentity,
  ): StudentBacklogIdentity {
    const studentNickname = primary.studentNickname ?? fallback.studentNickname;
    const studentName = primary.studentName ?? fallback.studentName;
    const studentSurname = primary.studentSurname ?? fallback.studentSurname;
    return {
      ...(studentNickname ? { studentNickname } : {}),
      ...(studentName ? { studentName } : {}),
      ...(studentSurname ? { studentSurname } : {}),
    };
  }

  private mergeIdentityIntoPayload(
    value: BacklogPayload | string | null | undefined,
    identity: StudentBacklogIdentity,
  ): BacklogPayload | string | null {
    if (!identity.studentNickname && !identity.studentName && !identity.studentSurname) {
      return value ?? null;
    }
    const payloadObject = this.readPlainPayloadObject(value);
    if (payloadObject) {
      return { ...payloadObject, ...identity };
    }
    if (value === null || value === undefined) {
      return { ...identity };
    }
    return value;
  }

  private parseJsonObjectValue(value: string | null): BacklogPayload | null {
    if (!value || !value.trim().startsWith('{')) {
      return null;
    }
    try {
      return this.readPlainPayloadObject(JSON.parse(value) as unknown);
    } catch {
      return null;
    }
  }

  private resolveTargetAccountId(item: BacklogItemResponse, parsedPayload: BacklogPayload | null): number | null {
    if (item.accountId > 0) {
      return item.accountId;
    }
    const candidate = parsedPayload?.studentAccountId ?? parsedPayload?.accountId;
    return typeof candidate === 'number' && Number.isInteger(candidate) && candidate > 0 ? candidate : null;
  }

  private async loadStudentIdentitiesByAccountId(
    accountIds: number[],
  ): Promise<ReadonlyMap<number, StudentBacklogIdentity>> {
    if (accountIds.length === 0) {
      return new Map<number, StudentBacklogIdentity>();
    }
    const accounts = await this.accountRepository.find({ where: { id: In(accountIds) }, select: ['id', 'userId'] });
    const userIds = Array.from(new Set(accounts.map((account) => account.userId).filter((id): id is number => id != null)));
    if (userIds.length === 0) {
      return new Map<number, StudentBacklogIdentity>();
    }
    const users = await this.userRepository.find({
      where: { id: In(userIds) },
      select: ['id', 'nickname', 'name', 'surname'],
    });
    const userIdentityById = new Map(users.map((user) => [user.id, this.mapUserToIdentity(user)]));
    const identityByAccountId = new Map<number, StudentBacklogIdentity>();
    for (const account of accounts) {
      const identity = account.userId != null ? userIdentityById.get(account.userId) : undefined;
      if (identity) {
        identityByAccountId.set(account.id, identity);
      }
    }
    return identityByAccountId;
  }

  private enrichLecturerBacklogItem(
    item: BacklogItemResponse,
    parsedPayload: BacklogPayload | null,
    identityByAccountId: ReadonlyMap<number, StudentBacklogIdentity>,
  ): BacklogItemResponse {
    const payloadIdentity = parsedPayload ? this.extractStudentIdentity(parsedPayload) : {};
    const targetAccountId = this.resolveTargetAccountId(item, parsedPayload);
    const dbIdentity = targetAccountId !== null ? (identityByAccountId.get(targetAccountId) ?? {}) : {};
    const merged = this.mergeStudentIdentities(dbIdentity, payloadIdentity);
    if (!merged.studentNickname && !merged.studentName && !merged.studentSurname) {
      return item;
    }
    const enrichedValue = parsedPayload ? serializeBacklogPayload({ ...parsedPayload, ...merged }) : item.value;
    return {
      ...item,
      value: enrichedValue,
      ...(merged.studentNickname ? { studentNickname: merged.studentNickname } : {}),
      ...(merged.studentName ? { studentName: merged.studentName } : {}),
      ...(merged.studentSurname ? { studentSurname: merged.studentSurname } : {}),
    };
  }

  /**
   * Batch-enriches lecturer backlog items with student nickname, first name, and surname
   * so both new and historical notifications include legal name alongside nickname.
   */
  private async enrichLecturerBacklogItems(items: BacklogItemResponse[]): Promise<BacklogItemResponse[]> {
    if (items.length === 0) {
      return items;
    }
    const parsedByIndex = items.map((item) => this.parseJsonObjectValue(item.value));
    const targetAccountIds = Array.from(
      new Set(
        items
          .map((item, index) => this.resolveTargetAccountId(item, parsedByIndex[index]))
          .filter((id): id is number => id !== null),
      ),
    );
    const identityByAccountId = await this.loadStudentIdentitiesByAccountId(targetAccountIds);
    return items.map((item, index) => this.enrichLecturerBacklogItem(item, parsedByIndex[index], identityByAccountId));
  }

  private buildListFilter(
    internalGroupId: number,
    types?: BacklogEventType[],
    accountId?: number,
  ) {
    return {
      groupId: internalGroupId,
      ...(types && types.length > 0 ? { type: In(types) } : {}),
      ...(accountId != null ? { accountId } : {}),
    };
  }

  private async fetchGroupEntries(
    internalGroupId: number,
    take: number,
    skip: number,
    types?: BacklogEventType[],
    accountId?: number,
  ): Promise<BacklogItemResponse[]> {
    const entries = await this.backlogRepository.find({
      where: this.buildListFilter(internalGroupId, types, accountId),
      order: { date: 'DESC' },
      take,
      skip,
    });

    return entries.map((entry) => ({
      id: entry.id,
      type: entry.type ?? 'UNKNOWN',
      date: entry.date?.toISOString() ?? new Date().toISOString(),
      value: entry.value,
      accountId: entry.accountId ?? 0,
      isRead: entry.isRead ?? false,
    }));
  }

  private async assertEnrolledStudent(
    req: Request,
    publicGroupId: number,
  ): Promise<{ internalGroupId: number; studentAccountId: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (primaryRole !== STUDENT_ROLE_NAME) {
      return { error: 'Forbidden: Requires privilege' };
    }

    const studentAccountId = await this.userRolesService.findAccountIdForRole(
      subject.userId,
      STUDENT_ROLE_NAME);
    if (studentAccountId === null) {
      return { error: 'Forbidden: Student account not found' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    const isEnrolled = await this.enrollmentRepository.exist({
      where: {
        groupId: internalGroupId,
        studentAccountId,
      },
    });
    if (!isEnrolled) {
      return { error: 'Forbidden: You are not enrolled in this group' };
    }

    return { internalGroupId, studentAccountId };
  }

  private async assertLecturerGroupAccess(
    req: Request,
    publicGroupId: number,
  ): Promise<{ internalGroupId: number } | { error: string }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      return { error: 'Unauthorized' };
    }

    const primaryRole = await this.userRolesService.resolvePrimaryRoleForUser(subject.userId);
    if (!primaryRole) {
      return { error: 'Forbidden: No role found' };
    }

    const hasPrivileges =
      primaryRole === SUPER_ROLE_NAME ||
      primaryRole === ADMINISTRATOR_ROLE_NAME ||
      primaryRole === LECTURER_ROLE_NAME;
    if (!hasPrivileges) {
      return { error: 'Forbidden: Requires privileges' };
    }

    let internalGroupId: number;
    try {
      internalGroupId = toInternalGroupId(publicGroupId);
    } catch {
      throw new BadRequestException('Invalid group ID');
    }

    if (primaryRole === LECTURER_ROLE_NAME || primaryRole === ADMINISTRATOR_ROLE_NAME) {
      const accountId = await this.userRolesService.findAccountIdForRole(
        subject.userId,
        primaryRole);
      if (accountId === null) {
        return { error: 'Forbidden: Requires privileges' };
      }

      const isOwner = await this.groupRepository.exist({
        where: {
          id: internalGroupId,
          teacherAccountId: accountId,
        },
      });
      if (!isOwner) {
        return { error: 'Forbidden: You are not the owner of this group' };
      }
    }

    return { internalGroupId };
  }
}
