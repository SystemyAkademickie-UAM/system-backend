import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { SessionService } from '../auth/session/session.service';
import { BacklogService } from '../backlog/backlog-service';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { RanksService } from '../gamification/ranks-service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { EnrollmentCodesService } from './enrollment-codes-service';
import { GroupsEnrollmentService } from './groups-enrollment-service';

describe('GroupsEnrollmentService', () => {
  let service: GroupsEnrollmentService;
  let ranksService: { findRankForPoints: jest.Mock };
  let backlogService: { logEvent: jest.Mock };
  let enrollmentRepository: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let groupRepository: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let studentStatsRepository: {
    create: jest.Mock;
    save: jest.Mock;
  };

  beforeEach(async () => {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(1),
    };

    ranksService = {
      findRankForPoints: jest.fn(),
    };
    backlogService = {
      logEvent: jest.fn().mockResolvedValue({}),
    };
    enrollmentRepository = {
      findOne: jest.fn(),
      create: jest.fn((data: Record<string, unknown>) => data),
      save: jest.fn().mockResolvedValue({ id: 55, groupId: 7, studentAccountId: 42 }),
    };
    groupRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 7, startingLives: 3, lives: 3 }),
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };
    studentStatsRepository = {
      create: jest.fn((data: Record<string, unknown>) => data),
      save: jest.fn().mockResolvedValue({}),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupsEnrollmentService,
        { provide: SessionService, useValue: { resolveSubjectFromRequest: jest.fn() } },
        { provide: UserRolesService, useValue: { findAccountIdForRoleInOrganization: jest.fn() } },
        { provide: RanksService, useValue: ranksService },
        { provide: EnrollmentCodesService, useValue: { validateCodeForGroup: jest.fn(), tryIncrementUseCount: jest.fn() } },
        { provide: BacklogService, useValue: backlogService },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(StudentStatsEntity), useValue: studentStatsRepository },
      ],
    }).compile();

    service = module.get(GroupsEnrollmentService);
  });

  describe('enrollStudentById', () => {
    it('logs STUDENT_JOINED and both student & lecturer initial rank notifications when initial rank exists', async () => {
      enrollmentRepository.findOne.mockResolvedValue(null);
      ranksService.findRankForPoints.mockResolvedValue({ id: 12, name: 'Rekrut' } as RankEntity);

      const result = await service.enrollStudentById(42, 7);

      expect(result).toEqual({ enrollmentId: 55, groupId: 7 });
      expect(studentStatsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          enrollmentId: 55,
          rankId: 12,
        }),
      );
      expect(backlogService.logEvent).toHaveBeenCalledTimes(3);
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        1,
        7,
        42,
        'STUDENT_JOINED',
        {
          message: 'Osoba studiująca dołączyła do grupy.',
          accountId: 42,
        },
      );
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        2,
        7,
        42,
        'INITIAL_RANK_ASSIGNED',
        {
          message: 'Przypisano rangę początkową: Rekrut.',
          rankId: 12,
          rankName: 'Rekrut',
          isInitialRank: true,
        },
      );
      expect(backlogService.logEvent).toHaveBeenNthCalledWith(
        3,
        7,
        42,
        'STUDENT_INITIAL_RANK_ASSIGNED',
        {
          message: 'Przypisano rangę początkową: Rekrut.',
          accountId: 42,
          rankId: 12,
          rankName: 'Rekrut',
          isInitialRank: true,
        },
      );
    });

    it('logs only STUDENT_JOINED when no rank applies for 0 points', async () => {
      enrollmentRepository.findOne.mockResolvedValue(null);
      ranksService.findRankForPoints.mockResolvedValue(null);

      const result = await service.enrollStudentById(42, 7);

      expect(result).toEqual({ enrollmentId: 55, groupId: 7 });
      expect(studentStatsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          enrollmentId: 55,
          rankId: null,
        }),
      );
      expect(backlogService.logEvent).toHaveBeenCalledTimes(1);
      expect(backlogService.logEvent).toHaveBeenCalledWith(
        7,
        42,
        'STUDENT_JOINED',
        {
          message: 'Osoba studiująca dołączyła do grupy.',
          accountId: 42,
        },
      );
    });

    it('returns existing enrollment without creating duplicate stats or notifications', async () => {
      enrollmentRepository.findOne.mockResolvedValue({ id: 99 });

      const result = await service.enrollStudentById(42, 7);

      expect(result).toEqual({ enrollmentId: 99, groupId: 7 });
      expect(enrollmentRepository.save).not.toHaveBeenCalled();
      expect(studentStatsRepository.save).not.toHaveBeenCalled();
      expect(backlogService.logEvent).not.toHaveBeenCalled();
    });
  });
});
