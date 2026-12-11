import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { SessionService } from '../auth/session/session.service';
import { BacklogService } from '../backlog/backlog-service';
import { BadgeEntity } from '../database/entities/badge.entity';
import { EarnedBadgeEntity } from '../database/entities/earned-badge.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { RanksService } from '../gamification/ranks-service';
import { GroupAuthorizationService } from '../groups/group-authorization.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { StudentBadgesService } from './student-badges-service';

describe('StudentBadgesService', () => {
  let service: StudentBadgesService;
  let ranksService: { calculateRankForPoints: jest.Mock };
  let backlogService: { logEvent: jest.Mock };
  let badgeRepository: { findOne: jest.Mock; find: jest.Mock };
  let enrollmentRepository: { findOne: jest.Mock; exist: jest.Mock };
  let groupAuthorizationService: {
    assertLecturerOwnsGroupFromRequest: jest.Mock;
    isLecturerOwner: jest.Mock;
  };
  let mockManager: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let mockQueryRunner: {
    connect: jest.Mock;
    startTransaction: jest.Mock;
    commitTransaction: jest.Mock;
    rollbackTransaction: jest.Mock;
    release: jest.Mock;
    manager: typeof mockManager;
  };

  beforeEach(async () => {
    ranksService = {
      calculateRankForPoints: jest.fn().mockResolvedValue(1),
    };
    backlogService = {
      logEvent: jest.fn().mockResolvedValue({}),
    };
    badgeRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 10,
        groupId: 7,
        name: 'Pionier',
        rewardAmount: 25,
      }),
      find: jest.fn(),
    };
    enrollmentRepository = {
      findOne: jest.fn().mockResolvedValue({
        id: 55,
        groupId: 7,
        studentAccountId: 42,
      }),
      exist: jest.fn(),
    };
    groupAuthorizationService = {
      assertLecturerOwnsGroupFromRequest: jest.fn().mockResolvedValue(undefined),
      isLecturerOwner: jest.fn(),
    };

    mockManager = {
      findOne: jest.fn(),
      create: jest.fn((_entity: unknown, data: Record<string, unknown>) => data),
      save: jest.fn((_entity: unknown, data: Record<string, unknown>) => Promise.resolve(data)),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    mockQueryRunner = {
      connect: jest.fn().mockResolvedValue(undefined),
      startTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      release: jest.fn().mockResolvedValue(undefined),
      manager: mockManager,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentBadgesService,
        { provide: SessionService, useValue: { resolveSubjectFromRequest: jest.fn() } },
        { provide: UserRolesService, useValue: { findAccountIdForRoleInOrganization: jest.fn(), findAccountIdForRole: jest.fn() } },
        { provide: RanksService, useValue: ranksService },
        { provide: BacklogService, useValue: backlogService },
        { provide: DataSource, useValue: { createQueryRunner: jest.fn(() => mockQueryRunner) } },
        { provide: getRepositoryToken(BadgeEntity), useValue: badgeRepository },
        { provide: getRepositoryToken(EarnedBadgeEntity), useValue: { find: jest.fn() } },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: GroupAuthorizationService, useValue: groupAuthorizationService },
      ],
    }).compile();

    service = module.get(StudentBadgesService);
  });

  describe('toggleBadge', () => {
    it('logs BADGE_EARNED for student and STUDENT_BADGE_GRANTED for lecturer on grant, plus RANK_UP when rank changes', async () => {
      ranksService.calculateRankForPoints.mockResolvedValue(2);
      mockManager.findOne.mockImplementation((entity: unknown) => {
        if (entity === EarnedBadgeEntity) return Promise.resolve(null);
        if (entity === StudentStatsEntity) {
          return Promise.resolve({ enrollmentId: 55, currency: 10, totalEarned: 10, rankId: 1 });
        }
        if (entity === RankEntity) return Promise.resolve({ id: 2, name: 'Mistrz' });
        return Promise.resolve(null);
      });

      const result = await service.toggleBadge({} as Request, 7, 42, 10);

      expect(result).toEqual({ isEarned: true });
      expect(backlogService.logEvent).toHaveBeenCalledTimes(3);
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        1,
        7,
        42,
        'BADGE_EARNED',
        {
          message: 'Otrzymano odznakę: Pionier.',
          badgeId: 10,
          badgeName: 'Pionier',
          rewardAmount: 25,
        },
        mockManager,
      );
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        2,
        7,
        42,
        'STUDENT_BADGE_GRANTED',
        {
          message: 'Przyznano odznakę: Pionier.',
          badgeId: 10,
          badgeName: 'Pionier',
          rewardAmount: 25,
        },
        mockManager,
      );
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        3,
        7,
        42,
        'RANK_UP',
        {
          message: 'Otrzymano wyższą rangę: Mistrz.',
          rankId: 2,
          rankName: 'Mistrz',
          previousRankId: 1,
        },
        mockManager,
      );
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });

    it('omits rewardAmount from STUDENT_BADGE_GRANTED when badge rewardAmount is 0', async () => {
      badgeRepository.findOne.mockResolvedValue({
        id: 11,
        groupId: 7,
        name: 'Honorowa',
        rewardAmount: 0,
      });
      ranksService.calculateRankForPoints.mockResolvedValue(1);
      mockManager.findOne.mockImplementation((entity: unknown) => {
        if (entity === EarnedBadgeEntity) return Promise.resolve(null);
        if (entity === StudentStatsEntity) {
          return Promise.resolve({ enrollmentId: 55, currency: 10, totalEarned: 10, rankId: 1 });
        }
        return Promise.resolve(null);
      });

      const result = await service.toggleBadge({} as Request, 7, 42, 11);

      expect(result).toEqual({ isEarned: true });
      expect(backlogService.logEvent).toHaveBeenCalledWith(
        7,
        42,
        'STUDENT_BADGE_GRANTED',
        {
          message: 'Przyznano odznakę: Honorowa.',
          badgeId: 11,
          badgeName: 'Honorowa',
        },
        mockManager,
      );
    });

    it('logs STUDENT_BADGE_REVOKED for lecturer without rewardAmount when revoking an earned badge', async () => {
      const existingEarned = { enrollmentId: 55, badgeId: 10 };
      mockManager.findOne.mockImplementation((entity: unknown) => {
        if (entity === EarnedBadgeEntity) return Promise.resolve(existingEarned);
        if (entity === StudentStatsEntity) {
          return Promise.resolve({ enrollmentId: 55, currency: 35, totalEarned: 35, rankId: 1 });
        }
        return Promise.resolve(null);
      });

      const result = await service.toggleBadge({} as Request, 7, 42, 10);

      expect(result).toEqual({ isEarned: false });
      expect(mockManager.remove).toHaveBeenCalledWith(EarnedBadgeEntity, existingEarned);
      expect(backlogService.logEvent).toHaveBeenCalledTimes(1);
      expect(backlogService.logEvent).toHaveBeenCalledWith(
        7,
        42,
        'STUDENT_BADGE_REVOKED',
        {
          message: 'Odebrano odznakę: Pionier.',
          badgeId: 10,
          badgeName: 'Pionier',
        },
        mockManager,
      );
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
    });
  });
});
