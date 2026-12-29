import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET, toInternalGroupId } from '../constants/group-api-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { HiddenGroupEntity } from '../database/entities/hidden-group.entity';
import type { SetGroupHiddenDto } from './dto/set-group-hidden.dto';

const POSTGRES_UNIQUE_VIOLATION_CODE = '23505';

/** Response returned by `PUT /api/groups/:groupId/hidden`. */
export interface SetGroupHiddenResponseBody {
  readonly groupId: number;
  readonly isHidden: boolean;
}

/**
 * Manages personal hidden-group preferences (`education.hidden_groups`)
 * for lecturers (their own groups) and enrolled students.
 */
@Injectable()
export class HiddenGroupsService {
  private readonly logger = new Logger(HiddenGroupsService.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly groupAccessPolicy: GroupAccessPolicy,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @InjectRepository(HiddenGroupEntity)
    private readonly hiddenGroupRepository: Repository<HiddenGroupEntity>) {}

  /**
   * Idempotently hides or unhides a group for the authenticated lecturer or enrolled student.
   */
  async setGroupHidden(
    req: Request,
    publicGroupId: number,
    dto: SetGroupHiddenDto): Promise<SetGroupHiddenResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, dto.auth);
    if (!subject) {
      throw new UnauthorizedException('Not authorized');
    }
    const internalGroupId = this.parseInternalGroupId(publicGroupId);
    const group = await this.groupRepository.findOne({
      where: { id: internalGroupId },
      select: ['id', 'teacherAccountId'],
    });
    if (!group) {
      throw new NotFoundException(`Group with id ${internalGroupId} not found`);
    }
    const accountId = await this.resolveEligibleAccountId(subject, group);
    if (dto.hidden) {
      await this.markHiddenIdempotent(accountId, internalGroupId);
    } else {
      await this.hiddenGroupRepository.delete({ accountId, groupId: internalGroupId });
    }
    this.logger.log(`Account ${accountId} set group ${internalGroupId} hidden=${dto.hidden}`);
    return {
      groupId: internalGroupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
      isHidden: dto.hidden,
    };
  }

  private parseInternalGroupId(publicGroupId: number): number {
    try {
      const internalGroupId = toInternalGroupId(publicGroupId);
      if (internalGroupId <= 0) {
        throw new BadRequestException('Invalid group ID');
      }
      return internalGroupId;
    } catch {
      throw new BadRequestException('Invalid group ID');
    }
  }

  private async resolveEligibleAccountId(
    subject: SessionSubject,
    group: Pick<GroupEntity, 'id' | 'teacherAccountId'>): Promise<number> {
    const lecturerAccountId = await this.groupAccessPolicy.lecturerAccountId(subject);
    if (lecturerAccountId !== null && group.teacherAccountId === lecturerAccountId) {
      return lecturerAccountId;
    }
    const studentAccountId = await this.groupAccessPolicy.studentAccountId(subject);
    if (studentAccountId !== null) {
      const isEnrolled = await this.enrollmentRepository.exist({
        where: { groupId: group.id, studentAccountId },
      });
      if (isEnrolled) {
        return studentAccountId;
      }
    }
    throw new ForbiddenException('Only group owners and enrolled students can hide groups');
  }

  private async markHiddenIdempotent(accountId: number, groupId: number): Promise<void> {
    const existing = await this.hiddenGroupRepository.findOne({ where: { accountId, groupId } });
    if (existing) {
      return;
    }
    const row = this.hiddenGroupRepository.create({ accountId, groupId });
    try {
      await this.hiddenGroupRepository.save(row);
    } catch (err: unknown) {
      if (this.isUniqueViolation(err)) {
        return;
      }
      throw err;
    }
  }

  private isUniqueViolation(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) {
      return false;
    }
    const record = err as { code?: unknown; driverError?: { code?: unknown } };
    return record.code === POSTGRES_UNIQUE_VIOLATION_CODE
      || record.driverError?.code === POSTGRES_UNIQUE_VIOLATION_CODE;
  }
}
