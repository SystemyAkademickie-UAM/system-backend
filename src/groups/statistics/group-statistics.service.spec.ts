import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { DataSource, Repository } from 'typeorm';

import type { SessionService, SessionSubject } from '../../auth/session/session.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../../constants/group-api-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../../constants/role-name-constants';
import type { AccountEntity } from '../../database/entities/account.entity';
import type { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import type { GroupEntity } from '../../database/entities/group.entity';
import type { UserRolesService } from '../../user-roles/user-roles-service';
import { GroupStatisticsCacheService } from './group-statistics-cache.service';
import { GroupStatisticsService } from './group-statistics.service';

const INTERNAL_GROUP_ID = 12;
const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + INTERNAL_GROUP_ID;

const mockReq = {} as Request;

function makeGroup(overrides: Partial<GroupEntity> = {}): GroupEntity {
  return {
    id: INTERNAL_GROUP_ID,
    teacherAccountId: 200,
    name: 'Drużyna Algorytmów',
    subjectName: 'Algorytmy',
    imageRef: null,
    description: null,
    currency: 'Kredyty',
    currencyEmoji: '🪙',
    lives: 3,
    startingLives: 3,
    livesIcon: null,
    livesEnabled: true,
    livesLabel: 'Tarcze',
    livesShopEnabled: true,
    shopOpen: true,
    shopOpensAt: null,
    rankShowMemberAvatars: true,
    createdAt: new Date('2026-10-01T10:00:00Z'),
    ...overrides,
  };
}

function makeSubject(userId: number, organizationId: number | null = 1): SessionSubject {
  return {
    userId,
    activeRole: null,
    sessionId: 1,
    organizationId,
  };
}

describe('GroupStatisticsService', () => {
  let service: GroupStatisticsService;
  let cacheService: GroupStatisticsCacheService;
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let userRolesService: {
    userHasRole: jest.Mock;
    userHasRoleInOrganization: jest.Mock;
    findAccountIdForRole: jest.Mock;
    findAccountIdForRoleInOrganization: jest.Mock;
  };
  let dataSource: { query: jest.Mock };
  let groupRepository: { findOne: jest.Mock };
  let accountRepository: { findOne: jest.Mock };
  let enrollmentRepository: { exist: jest.Mock };

  beforeEach(() => {
    cacheService = new GroupStatisticsCacheService({ ttlMs: 60_000, refreshCooldownMs: 0 });
    sessionService = {
      resolveSubjectFromRequest: jest.fn(),
    };
    userRolesService = {
      userHasRole: jest.fn().mockResolvedValue(false),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
      findAccountIdForRole: jest.fn().mockResolvedValue(null),
      findAccountIdForRoleInOrganization: jest.fn().mockResolvedValue(null),
    };
    dataSource = {
      query: jest.fn().mockResolvedValue([{}]),
    };
    groupRepository = {
      findOne: jest.fn().mockResolvedValue(makeGroup()),
    };
    accountRepository = {
      findOne: jest.fn().mockResolvedValue({ id: 200, organizationId: 1 }),
    };
    enrollmentRepository = {
      exist: jest.fn().mockResolvedValue(false),
    };

    service = new GroupStatisticsService(
      sessionService as unknown as SessionService,
      userRolesService as unknown as UserRolesService,
      dataSource as unknown as DataSource,
      groupRepository as unknown as Repository<GroupEntity>,
      accountRepository as unknown as Repository<AccountEntity>,
      enrollmentRepository as unknown as Repository<EnrollmentEntity>,
      cacheService,
    );
  });

  function setupDefaultQueryResults(overrides: { zeroStudents?: boolean } = {}): void {
    const zero = Boolean(overrides.zeroStudents);
    dataSource.query
      .mockResolvedValueOnce([
        zero
          ? {
              enrolled_students: 0,
              total_earned: 0,
              total_current_balance: 0,
              total_spent: 0,
              average_earned: 0,
              average_balance: 0,
              median_earned: 0,
              max_current_balance: 0,
              max_total_earned: 0,
              assigned_students: 0,
              average_lives: 0,
              students_with_zero_lives: 0,
              students_with_full_lives: 0,
            }
          : {
              enrolled_students: 10,
              total_earned: 1500,
              total_current_balance: 1100,
              total_spent: 400,
              average_earned: 150,
              average_balance: 110,
              median_earned: 145,
              max_current_balance: 240,
              max_total_earned: 310,
              assigned_students: 9,
              average_lives: 2.7,
              students_with_zero_lives: 1,
              students_with_full_lives: 7,
            },
      ])
      .mockResolvedValueOnce([{ active_last_7_days: zero ? 0 : 7, active_last_30_days: zero ? 0 : 9, posts_published: 4 }])
      .mockResolvedValueOnce([
        {
          total_available: 6,
          total_earned: zero ? 0 : 22,
          unique_badges_earned: zero ? 0 : 5,
          students_with_badge: zero ? 0 : 8,
          max_earned_by_single_student: zero ? 0 : 4,
        },
      ])
      .mockResolvedValueOnce([
        { tier_id: 1, tier_name: 'Zwykłe', default_key: 'common', color: '#859584', available_count: 3, earned_count: zero ? 0 : 15 },
      ])
      .mockResolvedValueOnce(
        zero
          ? []
          : [
              { badge_id: 11, name: 'Pierwszy krok', is_secret: false, earned_count: 8 },
              { badge_id: 12, name: null, is_secret: true, earned_count: 3 },
            ],
      )
      .mockResolvedValueOnce([
        {
          published_items: 5,
          total_purchased: zero ? 0 : 12,
          total_used: zero ? 0 : 4,
          currently_held: zero ? 0 : 8,
          total_currency_spent: zero ? 0 : 350,
          extra_lives_purchased: zero ? 0 : 2,
        },
      ])
      .mockResolvedValueOnce(
        zero ? [] : [{ item_id: 31, name: 'Dodatkowy czas', is_extra_life: false, purchase_count: 5 }],
      )
      .mockResolvedValueOnce([
        {
          total_stages: 3,
          total_activities: 5,
          total_completions: zero ? 0 : 35,
          max_completed_by_single_student: zero ? 0 : 5,
        },
      ])
      .mockResolvedValueOnce([
        { stage_id: 101, name: 'Etap 1', activities_count: 3, completions_count: zero ? 0 : 24 },
      ])
      .mockResolvedValueOnce([
        { rank_id: 201, name: 'Adept', required_points: 0, students_count: zero ? 0 : 4 },
        { rank_id: 202, name: 'Mistrz', required_points: 200, students_count: zero ? 0 : 5 },
      ]);
  }

  describe('access control', () => {
    it('throws UnauthorizedException when caller is not authenticated', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws BadRequestException when publicGroupId is invalid (below offset)', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(1));
      await expect(service.getGroupStatistics(mockReq, 5)).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when group does not exist', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(1));
      groupRepository.findOne.mockResolvedValue(null);
      await expect(service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException when student is not enrolled in the group', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(10, 1));
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === STUDENT_ROLE_NAME ? 555 : null,
      );
      enrollmentRepository.exist.mockResolvedValue(false);

      await expect(service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ForbiddenException when lecturer does not own the group', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(11, 1));
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === LECTURER_ROLE_NAME ? 999 : null,
      );

      await expect(service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ForbiddenException when administrator belongs to another organization', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(12, 2));
      accountRepository.findOne.mockResolvedValue({ id: 200, organizationId: 1 });
      userRolesService.userHasRoleInOrganization.mockImplementation(
        async (_userId: number, orgId: number, role: string) =>
          orgId === 2 && role === ADMINISTRATOR_ROLE_NAME,
      );

      await expect(service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('computes statistics without a member check for an already-authorized report', async () => {
      setupDefaultQueryResults();
      const stats = await service.getComputedGroupStatistics(INTERNAL_GROUP_ID);
      expect(stats.groupId).toBe(PUBLIC_GROUP_ID);
      expect(stats).not.toHaveProperty('session');
      expect(sessionService.resolveSubjectFromRequest).not.toHaveBeenCalled();
      expect(userRolesService.userHasRole).not.toHaveBeenCalled();
    });

    it('throws NotFoundException from getComputedGroupStatistics when the group is missing', async () => {
      groupRepository.findOne.mockResolvedValue(null);
      await expect(service.getComputedGroupStatistics(INTERNAL_GROUP_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(sessionService.resolveSubjectFromRequest).not.toHaveBeenCalled();
    });

    it('allows enrolled student, group lecturer owner, same-org admin, and super role', async () => {
      setupDefaultQueryResults();
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(10, 1));
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === STUDENT_ROLE_NAME ? 555 : null,
      );
      enrollmentRepository.exist.mockResolvedValue(true);
      const studentView = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);
      expect(studentView.groupId).toBe(PUBLIC_GROUP_ID);

      // Same-org lecturer owner
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === LECTURER_ROLE_NAME ? 200 : null,
      );
      const lecturerView = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);
      expect(lecturerView.groupId).toBe(PUBLIC_GROUP_ID);

      // Same-org administrator
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(null);
      userRolesService.userHasRoleInOrganization.mockImplementation(
        async (_userId: number, orgId: number, role: string) =>
          orgId === 1 && role === ADMINISTRATOR_ROLE_NAME,
      );
      const adminView = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);
      expect(adminView.groupId).toBe(PUBLIC_GROUP_ID);

      // Super role
      userRolesService.userHasRoleInOrganization.mockResolvedValue(false);
      userRolesService.userHasRole.mockImplementation(
        async (_userId: number, role: string) => role === SUPER_ROLE_NAME,
      );
      const superView = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);
      expect(superView.groupId).toBe(PUBLIC_GROUP_ID);
    });
  });

  describe('aggregation, anonymity & edge cases', () => {
    beforeEach(() => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(makeSubject(1, 1));
      userRolesService.userHasRole.mockImplementation(
        async (_u: number, role: string) => role === SUPER_ROLE_NAME,
      );
    });

    it('returns full anonymized aggregate metrics and masks secret badge names', async () => {
      setupDefaultQueryResults();

      const stats = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);

      expect(stats.groupId).toBe(PUBLIC_GROUP_ID);
      expect(stats.currencyMeta).toEqual({ name: 'Kredyty', emoji: '🪙' });
      expect(stats.members.enrolledStudents).toBe(10);
      expect(stats.currency.totalEarned).toBe(1500);
      expect(stats.currency.maxCurrentBalance).toBe(240);
      expect(stats.badges.averagePerStudent).toBe(2.2);
      expect(stats.badges.mostPopular).toEqual([
        { badgeId: 11, name: 'Pierwszy krok', isSecret: false, earnedCount: 8, sharePercent: 80 },
        { badgeId: 12, name: null, isSecret: true, earnedCount: 3, sharePercent: 30 },
      ]);
      expect(stats.activities.averageCompletionRatePercent).toBe(70);
      expect(stats.lives.enabled).toBe(true);
      expect(stats.lives.extraLivesPurchased).toBe(2);

      // Anonymity invariant: no personal student keys or arrays in payload
      const serialized = JSON.stringify(stats);
      expect(serialized).not.toContain('nickname');
      expect(serialized).not.toContain('surname');
      expect(serialized).not.toContain('email');
      expect(serialized).not.toContain('studentAccountId');
      expect(serialized).not.toContain('userId');
    });

    it('handles zero enrolled students gracefully without NaN values', async () => {
      setupDefaultQueryResults({ zeroStudents: true });

      const stats = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);

      expect(stats.members.enrolledStudents).toBe(0);
      expect(stats.badges.averagePerStudent).toBe(0);
      expect(stats.activities.averageCompletionRatePercent).toBe(0);
      expect(stats.activities.stageBreakdown[0].completionRatePercent).toBe(0);
      expect(stats.ranks.distribution[0].sharePercent).toBe(0);
      expect(JSON.stringify(stats)).not.toContain('NaN');
    });

    it('serves 25 concurrent requests from one SQL batch and recomputes after cache invalidation', async () => {
      setupDefaultQueryResults();

      const results = await Promise.all(
        Array.from({ length: 25 }, () => service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID)),
      );

      expect(results).toHaveLength(25);
      // 10 parallel SQL queries for a single computation
      expect(dataSource.query).toHaveBeenCalledTimes(10);

      // Invalidate cache after a group mutation and confirm fresh compute occurs on next read
      cacheService.invalidateGroup(INTERNAL_GROUP_ID);
      setupDefaultQueryResults({ zeroStudents: true });

      const updated = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID);
      expect(updated.members.enrolledStudents).toBe(0);
      expect(dataSource.query).toHaveBeenCalledTimes(20);
    });

    it('never returns student names to students even when includeNames=true', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({
        ...makeSubject(30, 1),
        activeRole: STUDENT_ROLE_NAME,
      });
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(300);
      enrollmentRepository.exist.mockResolvedValue(true);
      setupDefaultQueryResults();

      const stats = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID, {
        includeNames: true,
      });

      expect(stats.canViewStudentNames).toBe(false);
      expect(stats.studentNamesIncluded).toBe(false);
      expect(stats.students).toBeUndefined();
      // Only the 10 anonymous aggregate queries ran
      expect(dataSource.query).toHaveBeenCalledTimes(10);
    });

    it('returns student names breakdown to group owner lecturer when includeNames=true', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({
        ...makeSubject(10, 1),
        activeRole: LECTURER_ROLE_NAME,
      });
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(200);
      setupDefaultQueryResults();
      dataSource.query.mockResolvedValueOnce([
        {
          account_id: 300,
          name: 'Jan',
          surname: 'Kowalski',
          nickname: 'jank',
          current_balance: 50,
          total_earned: 120,
          rank_name: 'Adept',
          completed_activities: 3,
          earned_badges: 2,
          purchases_count: 1,
          lives: 3,
        },
      ]);

      const stats = await service.getGroupStatistics(mockReq, PUBLIC_GROUP_ID, {
        includeNames: true,
      });

      expect(stats.canViewStudentNames).toBe(true);
      expect(stats.studentNamesIncluded).toBe(true);
      expect(stats.students).toHaveLength(1);
      expect(stats.students?.[0]).toEqual({
        accountId: 300,
        name: 'Jan',
        surname: 'Kowalski',
        nickname: 'jank',
        currentBalance: 50,
        totalEarned: 120,
        rankName: 'Adept',
        completedActivities: 3,
        earnedBadges: 2,
        purchasesCount: 1,
        lives: 3,
      });
    });
  });
});
