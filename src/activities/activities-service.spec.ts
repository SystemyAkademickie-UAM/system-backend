import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';
import { ActivitiesService } from './activities-service';
import { SessionService } from '../auth/session/session.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { ActivityEntity } from '../database/entities/activity.entity';
import { StageEntity } from '../database/entities/stage.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ActivityBacklogEntity } from '../database/entities/activity-backlog.entity';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID } from '../constants/activity-api-constants';

describe('ActivitiesService', () => {
  let service: ActivitiesService;
  let activityRepository: any;
  let stageRepository: any;
  let activityBacklogRepository: any;
  let sessionService: any;
  let userRolesService: any;
  let groupAuthorizationService: {
    assertLecturerOwnsGroup: jest.Mock;
    isLecturerOwner: jest.Mock;
  };
  let groupAccessPolicy: {
    assertCanReadGroup: jest.Mock;
    canManageGroup: jest.Mock;
  };
  let mockQueryBuilder: {
    select: jest.Mock;
    addSelect: jest.Mock;
    innerJoin: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    groupBy: jest.Mock;
    orderBy: jest.Mock;
    getRawMany: jest.Mock;
  };

  beforeEach(async () => {
    sessionService = {
      resolveSubjectFromRequest: jest.fn().mockResolvedValue({ userId: 1 }),
    };
    userRolesService = {
      findAccountIdForRole: jest.fn().mockResolvedValue(10), // Lecturer
      userHasRole: jest.fn().mockResolvedValue(true),
    };
    
    activityRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    
    stageRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
    };
    
    mockQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(),
    };
    
    activityBacklogRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
    };
    groupAuthorizationService = {
      assertLecturerOwnsGroup: jest.fn().mockResolvedValue(10),
      isLecturerOwner: jest.fn().mockResolvedValue(true),
    };
    groupAccessPolicy = {
      assertCanReadGroup: jest.fn().mockResolvedValue(undefined),
      canManageGroup: jest.fn().mockResolvedValue(true),
    };
    stageRepository.findOne.mockResolvedValue({ id: 10, groupId: 1, visibilityStatus: 1 });
    activityRepository.save = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivitiesService,
        { provide: SessionService, useValue: sessionService },
        { provide: UserRolesService, useValue: userRolesService },
        { provide: getRepositoryToken(ActivityEntity), useValue: activityRepository },
        { provide: getRepositoryToken(StageEntity), useValue: stageRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: {} },
        { provide: getRepositoryToken(ActivityBacklogEntity), useValue: activityBacklogRepository },
        {
          provide: GroupAuthorizationService,
          useValue: groupAuthorizationService,
        },
        { provide: GroupAccessPolicy, useValue: groupAccessPolicy },
      ],
    }).compile();

    service = module.get<ActivitiesService>(ActivitiesService);
  });

  describe('retrieveActivities', () => {
    it('should attach completionCount from backlog correctly', async () => {
      // Setup mock activities
      activityRepository.find.mockResolvedValue([
        { id: 1, stageId: 10, name: 'Activity 1', currency: 100, educationalDescription: '', storyDescription: '' },
        { id: 2, stageId: 10, name: 'Activity 2', currency: 50, educationalDescription: '', storyDescription: '' },
        { id: 3, stageId: 10, name: 'Activity 3', currency: 25, educationalDescription: '', storyDescription: '' },
      ]);
      
      // Setup raw counts from Postgres driver (strings)
      mockQueryBuilder.getRawMany.mockResolvedValue([
        { activityId: '1', count: '5' },
        { activityId: '2', count: '10' },
        // activity 3 has no backlog row
      ]);
      
      const req = {} as Request;
      const result = await service.handleActivity(req, { method: 'retrieve', stageId: 10 });
      
      expect(result.statusCode).toBe(200);
      expect(result.activities).toBeDefined();
      
      const activities = result.activities!;
      expect(activities.length).toBe(3);
      
      const act1 = activities.find(a => a.id === 1);
      expect(act1?.completionCount).toBe(5);
      
      const act2 = activities.find(a => a.id === 2);
      expect(act2?.completionCount).toBe(10);
      
      const act3 = activities.find(a => a.id === 3);
      expect(act3?.completionCount).toBe(0); // fallback to 0
      expect(act1?.isVisible).toBe(true);
    });

    it('should attach completionCount and completedAt for student', async () => {
      groupAccessPolicy.canManageGroup.mockResolvedValue(false);
      userRolesService.userHasRole.mockResolvedValue(false);
      activityRepository.find.mockResolvedValue([
        { id: 1, stageId: 10, name: 'Activity 1', currency: 100, educationalDescription: '', storyDescription: '', isVisible: true },
        { id: 2, stageId: 10, name: 'Activity 2', currency: 50, educationalDescription: '', storyDescription: '', isVisible: true },
      ]);
      stageRepository.find.mockResolvedValue([
        { id: 10, visibilityStatus: 1 },
      ]);
      const mockDate = new Date('2026-11-05T14:30:00.000Z');
      mockQueryBuilder.getRawMany
        .mockResolvedValueOnce([{ activityId: '1', count: '3' }])
        .mockResolvedValueOnce([{ activityId: '1', completedAt: mockDate }]);

      const req = {} as Request;
      const result = await service.handleActivity(req, { method: 'retrieve', stageId: 10 });

      expect(result.statusCode).toBe(200);
      expect(result.activities).toBeDefined();
      expect(result.activities?.length).toBe(2);

      const act1 = result.activities?.find(a => a.id === 1);
      expect(act1?.isCompleted).toBe(true);
      expect(act1?.completedAt).toBe(mockDate.toISOString());
      expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('ab.date', 'DESC', 'NULLS LAST');

      const act2 = result.activities?.find(a => a.id === 2);
      expect(act2?.isCompleted).toBe(false);
      expect(act2?.completedAt).toBeNull();
    });

    it('rejects retrieve without stageId or activityId', async () => {
      const result = await service.handleActivity({} as Request, { method: 'retrieve' });
      expect(result.statusCode).toBe(403);
      expect(result.activity).toBe(ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID);
    });

    it('omits a hidden activity for a student', async () => {
      groupAccessPolicy.canManageGroup.mockResolvedValue(false);
      userRolesService.userHasRole.mockResolvedValue(false);
      activityRepository.find.mockResolvedValue([
        { id: 1, stageId: 10, name: 'Activity 1', currency: 100, educationalDescription: '', storyDescription: '', isVisible: true },
        { id: 2, stageId: 10, name: 'Activity 2', currency: 50, educationalDescription: '', storyDescription: '', isVisible: false },
      ]);
      stageRepository.find.mockResolvedValue([
        { id: 10, visibilityStatus: 1 },
      ]);
      mockQueryBuilder.getRawMany.mockResolvedValue([]);

      const req = {} as Request;
      const result = await service.handleActivity(req, { method: 'retrieve', stageId: 10 });

      expect(result.statusCode).toBe(200);
      expect(result.activities?.map((activity) => activity.id)).toEqual([1]);
    });

    it('ignores an empty completion date and keeps a dated row', async () => {
      activityRepository.find.mockResolvedValue([
        { id: 1, stageId: 10, name: 'Activity 1', currency: 100, educationalDescription: '', storyDescription: '', isVisible: true },
      ]);
      const datedCompletion = new Date('2026-11-01T08:00:00.000Z');
      mockQueryBuilder.getRawMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { activityId: '1', completedAt: null },
          { activityId: '1', completedAt: 'not-a-date' },
          { activityId: '1', completedAt: datedCompletion },
        ]);

      const req = {} as Request;
      const result = await service.handleActivity(req, { method: 'retrieve', stageId: 10 });
      const activity = result.activities?.find((item) => item.id === 1);

      expect(result.activities).toHaveLength(1);
      expect(activity?.isCompleted).toBe(true);
      expect(activity?.completedAt).toBe(datedCompletion.toISOString());
    });
  });

  describe('modifyActivity', () => {
    it('refuses a stage move into a group the lecturer does not own', async () => {
      activityRepository.findOne.mockResolvedValue({ id: 7, stageId: 1, name: 'Quest' });
      stageRepository.findOne
        .mockResolvedValueOnce({ id: 1, groupId: 11 })
        .mockResolvedValueOnce({ id: 2, groupId: 99 });
      groupAuthorizationService.assertLecturerOwnsGroup
        .mockResolvedValueOnce(10)
        .mockRejectedValueOnce(new ForbiddenException('Not authorized to manage this group'));

      const result = await service.handleActivity({} as Request, {
        method: 'modify',
        activityId: 7,
        stageId: 2,
      });

      expect(result.activity).toBe(ACTIVITY_RESPONSE_NOT_AUTHORIZED_ID);
      expect(activityRepository.save).not.toHaveBeenCalled();
      expect(groupAuthorizationService.assertLecturerOwnsGroup).toHaveBeenCalledWith({ userId: 1 }, 99);
    });
  });
});
