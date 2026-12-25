import { Injectable, Logger, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { SessionService } from '../auth/session/session.service';
import {
  ACTIVITY_API_JSON_STATUS_BAD_REQUEST,
  ACTIVITY_API_JSON_STATUS_FORBIDDEN,
  ACTIVITY_API_JSON_STATUS_OK,
  ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
  ACTIVITY_RESPONSE_NOT_CREATED_ID,
  ACTIVITY_RESPONSE_NOT_FOUND_ID,
  ACTIVITY_RESPONSE_STAGE_NOT_FOUND_ID,
  type ActivityMethod,
} from '../constants/activity-api-constants';
import { LECTURER_ROLE_NAME } from '../constants/role-name-constants';
import { ActivityBacklogEntity } from '../database/entities/activity-backlog.entity';
import { ActivityEntity } from '../database/entities/activity.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { StageEntity } from '../database/entities/stage.entity';
import { UserRolesService } from '../user-roles/user-roles-service';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { parseActivityRequest, type ParsedActivityRequest } from './activity-request-parser';

export type ActivityResponseBody = {
  statusCode: number;
  method: ActivityMethod;
  activity: number;
  activities?: Array<{
    id: number;
    stageId: number;
    name: string;
    currency: number;
    completionCount: number;
    educationalDescription: string;
    storyDescription: string;
    isVisible: boolean;
    completedAt?: string | null;
    isCompleted?: boolean;
  }>;
};

@Injectable()
export class ActivitiesService {
  private readonly logger = new Logger(ActivitiesService.name);

  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    @InjectRepository(ActivityEntity)
    private readonly activityRepository: Repository<ActivityEntity>,
    @InjectRepository(StageEntity)
    private readonly stageRepository: Repository<StageEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(ActivityBacklogEntity)
    private readonly activityBacklogRepository: Repository<ActivityBacklogEntity>,
    private readonly groupAuthorizationService: GroupAuthorizationService,
    private readonly groupAccessPolicy: GroupAccessPolicy) {}

  async handleActivity(req: Request, body: unknown): Promise<ActivityResponseBody> {
    const parsed = parseActivityRequest(body);
    if (!parsed.ok) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_BAD_REQUEST,
        method: parsed.method,
        activity: parsed.activity,
      };
    }
    const request = parsed.request;
    const method = request.method;
    if (method === 'post') {
      return this.createActivity(req, request);
    }
    if (method === 'modify') {
      return this.modifyActivity(req, request);
    }
    if (method === 'remove') {
      return this.removeActivity(req, request);
    }
    return this.retrieveActivities(req, request);
  }

  private async createActivity(
    req: Request,
    body: ParsedActivityRequest): Promise<ActivityResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, body.auth);
    if (!subject) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'post', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
    }
    const isLecturer = await this.userRolesService.userHasRole(subject.userId, LECTURER_ROLE_NAME);
    if (!isLecturer) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'post', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
    }
    if (!body.stageId || !body.name || body.currency === undefined) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'post', activity: ACTIVITY_RESPONSE_NOT_CREATED_ID };
    }
    const stageExists = await this.stageRepository.exist({ where: { id: body.stageId } });
    if (!stageExists) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'post', activity: ACTIVITY_RESPONSE_STAGE_NOT_FOUND_ID };
    }
    const stage = await this.stageRepository.findOne({ where: { id: body.stageId }, select: ['id', 'groupId'] });
    if (!stage) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'post', activity: ACTIVITY_RESPONSE_STAGE_NOT_FOUND_ID };
    }
    try {
      await this.groupAuthorizationService.assertLecturerOwnsGroup(subject, stage.groupId);
      const entity = this.activityRepository.create({
        stageId: body.stageId,
        name: body.name.trim(),
        currency: body.currency,
        educationalDescription: body.educationalDescription?.trim() ?? '',
        storyDescription: body.storyDescription?.trim() ?? '',
        isVisible: body.isVisible ?? true,
      });
      const saved = await this.activityRepository.save(entity);
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'post', activity: saved.id };
    } catch (err) {
      if (err instanceof ForbiddenException) {
        return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'post', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
      }
      this.logger.error(`Activity creation failed: ${err instanceof Error ? err.message : String(err)}`);
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'post', activity: ACTIVITY_RESPONSE_NOT_CREATED_ID };
    }
  }

  private async modifyActivity(
    req: Request,
    body: ParsedActivityRequest): Promise<ActivityResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, body.auth);
    if (!subject) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
    }
    const isLecturer = await this.userRolesService.userHasRole(subject.userId, LECTURER_ROLE_NAME);
    if (!isLecturer) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
    }
    if (!body.activityId) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_FOUND_ID };
    }
    const existing = await this.activityRepository.findOne({ where: { id: body.activityId } });
    if (!existing) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_FOUND_ID };
    }
    const stage = await this.stageRepository.findOne({ where: { id: existing.stageId }, select: ['id', 'groupId'] });
    if (!stage) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_FOUND_ID };
    }
    try {
      await this.groupAuthorizationService.assertLecturerOwnsGroup(subject, stage.groupId);
      if (body.stageId !== undefined && body.stageId !== existing.stageId) {
        const destinationStage = await this.stageRepository.findOne({
          where: { id: body.stageId },
          select: ['id', 'groupId'],
        });
        if (!destinationStage) {
          return {
            statusCode: ACTIVITY_API_JSON_STATUS_OK,
            method: 'modify',
            activity: ACTIVITY_RESPONSE_STAGE_NOT_FOUND_ID,
          };
        }
        await this.groupAuthorizationService.assertLecturerOwnsGroup(subject, destinationStage.groupId);
      }
      if (body.name !== undefined) {
        existing.name = body.name.trim();
      }
      if (body.stageId !== undefined) {
        existing.stageId = body.stageId;
      }
      if (body.currency !== undefined) {
        existing.currency = body.currency;
      }
      if (body.educationalDescription !== undefined) {
        existing.educationalDescription = body.educationalDescription.trim();
      }
      if (body.storyDescription !== undefined) {
        existing.storyDescription = body.storyDescription.trim();
      }
      if (body.isVisible !== undefined) {
        existing.isVisible = body.isVisible;
      }
      await this.activityRepository.save(existing);
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'modify', activity: existing.id };
    } catch (err) {
      if (err instanceof ForbiddenException) {
        return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
      }
      this.logger.error(`Activity modification failed: ${err instanceof Error ? err.message : String(err)}`);
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'modify', activity: ACTIVITY_RESPONSE_NOT_FOUND_ID };
    }
  }

  private async removeActivity(
    req: Request,
    body: ParsedActivityRequest): Promise<ActivityResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, body.auth);
    if (!subject) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
      };
    }
    const isLecturer = await this.userRolesService.userHasRole(subject.userId, LECTURER_ROLE_NAME);
    if (!isLecturer) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
      };
    }
    if (!body.activityId) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_OK,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_FOUND_ID,
      };
    }
    const activity = await this.activityRepository.findOne({ where: { id: body.activityId } });
    if (!activity) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_OK,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_FOUND_ID,
      };
    }
    const stage = await this.stageRepository.findOne({ where: { id: activity.stageId } });
    if (!stage) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_OK,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_FOUND_ID,
      };
    }
    try {
      await this.groupAuthorizationService.assertLecturerOwnsGroup(subject, stage.groupId);
    } catch (err) {
      if (err instanceof ForbiddenException) {
        return {
          statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN,
          method: 'remove',
          activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
        };
      }
      throw err;
    }
    try {
      await this.activityBacklogRepository.delete({ activityId: body.activityId });
      const result = await this.activityRepository.delete({ id: body.activityId });
      if (result.affected === 0) {
        return {
          statusCode: ACTIVITY_API_JSON_STATUS_OK,
          method: 'remove',
          activity: ACTIVITY_RESPONSE_NOT_FOUND_ID,
        };
      }
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'remove', activity: body.activityId };
    } catch (err) {
      this.logger.error(`Activity removal failed: ${err instanceof Error ? err.message : String(err)}`);
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_OK,
        method: 'remove',
        activity: ACTIVITY_RESPONSE_NOT_FOUND_ID,
      };
    }
  }

  private async retrieveActivities(
    req: Request,
    body: ParsedActivityRequest): Promise<ActivityResponseBody> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, body.auth);
    if (!subject) {
      return { statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN, method: 'retrieve', activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID };
    }
    if (!body.stageId && !body.activityId) {
      return {
        statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN,
        method: 'retrieve',
        activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
      };
    }
    try {
      let stageId = body.stageId ?? null;
      if (stageId == null && body.activityId) {
        const activityForAccess = await this.activityRepository.findOne({
          where: { id: body.activityId },
          select: ['id', 'stageId'],
        });
        stageId = activityForAccess?.stageId ?? null;
      }
      if (stageId == null) {
        return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'retrieve', activity: 0, activities: [] };
      }
      const stage = await this.stageRepository.findOne({
        where: { id: stageId },
        select: ['id', 'groupId', 'visibilityStatus'],
      });
      if (!stage) {
        return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'retrieve', activity: 0, activities: [] };
      }
      try {
        await this.groupAccessPolicy.assertCanReadGroup(subject, stage.groupId);
      } catch (err) {
        if (err instanceof ForbiddenException) {
          return {
            statusCode: ACTIVITY_API_JSON_STATUS_FORBIDDEN,
            method: 'retrieve',
            activity: ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID,
          };
        }
        throw err;
      }
      const canManageGroup = await this.groupAccessPolicy.canManageGroup(subject, stage.groupId);
      let activities: ActivityEntity[];
      if (body.stageId) {
        activities = await this.activityRepository.find({ where: { stageId: body.stageId }, order: { id: 'ASC' } });
      } else {
        const single = await this.activityRepository.findOne({ where: { id: body.activityId } });
        activities = single ? [single] : [];
      }
      if (!canManageGroup) {
        if (stage.visibilityStatus === 0) {
          activities = [];
        } else {
          activities = activities.filter((activity) => activity.isVisible !== false);
        }
      }

      const countsMap = new Map<number, number>();
      const userCompletionsMap = new Map<number, string>();

      if (activities.length > 0) {
        const activityIds = activities.map((a) => a.id);

        const counts = await this.activityBacklogRepository
          .createQueryBuilder('ab')
          .select('ab.activity_id', 'activityId')
          .addSelect('COUNT(DISTINCT ab.account_id)', 'count')
          .where('ab.activity_id IN (:...ids)', { ids: activityIds })
          .groupBy('ab.activity_id')
          .getRawMany();
        for (const row of counts) {
          countsMap.set(Number(row.activityId), Number(row.count));
        }

        const userCompletions = await this.activityBacklogRepository
          .createQueryBuilder('ab')
          .innerJoin('auth.accounts', 'acc', 'acc.id = ab.account_id')
          .select('ab.activity_id', 'activityId')
          .addSelect('ab.date', 'completedAt')
          .where('ab.activity_id IN (:...ids)', { ids: activityIds })
          .andWhere('acc.user_id = :userId', { userId: subject.userId })
          .orderBy('ab.date', 'DESC', 'NULLS LAST')
          .getRawMany();

        for (const row of userCompletions) {
          const actId = Number(row.activityId);
          if (userCompletionsMap.has(actId) || row.completedAt == null) {
            continue;
          }
          const completedAt = new Date(row.completedAt);
          if (Number.isNaN(completedAt.getTime())) {
            continue;
          }
          userCompletionsMap.set(actId, completedAt.toISOString());
        }
      }

      return {
        statusCode: ACTIVITY_API_JSON_STATUS_OK,
        method: 'retrieve',
        activity: activities.length,
        activities: activities.map((a) => {
          const completedAt = userCompletionsMap.get(a.id) ?? null;
          return {
            id: a.id,
            stageId: a.stageId,
            name: a.name,
            currency: a.currency,
            completionCount: countsMap.get(a.id) ?? 0,
            educationalDescription: a.educationalDescription,
            storyDescription: a.storyDescription,
            isVisible: a.isVisible ?? true,
            completedAt,
            isCompleted: completedAt !== null,
          };
        }),
      };
    } catch (err) {
      this.logger.error(`Activity retrieval failed: ${err instanceof Error ? err.message : String(err)}`);
      return { statusCode: ACTIVITY_API_JSON_STATUS_OK, method: 'retrieve', activity: 0, activities: [] };
    }
  }
}
