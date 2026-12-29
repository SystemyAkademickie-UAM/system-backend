import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { mockGroupAccessPolicy } from '../auth/access/group-access-policy.test-utils';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { GROUP_API_JSON_STATUS_OK, GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { LECTURER_ROLE_NAME, STUDENT_ROLE_NAME } from '../constants/role-name-constants';
import { AccountEntity } from '../database/entities/account.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { HiddenGroupEntity } from '../database/entities/hidden-group.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { UserRolesService } from '../user-roles/user-roles-service';
import { EnrollmentCodesService } from './enrollment-codes-service';
import { GroupsService } from './groups-service';
import { ShopItemsService } from '../gamification/shop-items-service';
import { BacklogService } from '../backlog/backlog-service';

type MockQueryBuilder = {
  leftJoin: jest.Mock;
  select: jest.Mock;
  addSelect: jest.Mock;
  setParameter: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  groupBy: jest.Mock;
  addGroupBy: jest.Mock;
  orderBy: jest.Mock;
  getRawMany: jest.Mock;
};

type MockGroupRepository = {
  createQueryBuilder: jest.Mock<MockQueryBuilder, []>;
  create: jest.Mock;
  save: jest.Mock;
  findOne: jest.Mock;
  exist: jest.Mock;
  update: jest.Mock;
  manager?: { transaction: jest.Mock };
};

const mockRequest = {} as Request;

function mockSubject(userId: number, organizationId: number | null = 1): SessionSubject {
  return { userId, activeRole: null, sessionId: 1, organizationId };
}

describe('GroupsService', () => {
  let service: GroupsService;
  let sessionService: jest.Mocked<SessionService>;
  let userRolesService: jest.Mocked<UserRolesService>;
  let enrollmentCodesService: jest.Mocked<EnrollmentCodesService>;
  let mockQueryBuilder: MockQueryBuilder;
  let groupRepository: MockGroupRepository;
  let enrollmentRepository: Record<string, jest.Mock>;
  let studentStatsRepository: Record<string, jest.Mock>;
  let hiddenGroupRepository: { find: jest.Mock };
  let groupAccessPolicy: ReturnType<typeof mockGroupAccessPolicy>;

  beforeEach(async () => {
    const mockSessionService = {
      resolveSubjectFromRequest: jest.fn(),
    };
    const mockUserRolesService = {
      findAccountIdForRole: jest.fn(),
      findAccountIdForRoleInOrganization: jest.fn(),
      userHasRole: jest.fn().mockResolvedValue(false),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
    };
    const mockEnrollmentCodesService = {
      findLatestActiveCode: jest.fn(),
      createCode: jest.fn(),
    };
    const mockShopItemsService = {
      ensureDefaultExtraLifeItem: jest.fn().mockResolvedValue({ id: 1 }),
    };
    const mockBacklogService = {
      notifyEnrolledStudents: jest.fn().mockResolvedValue(undefined),
      logEvent: jest.fn().mockResolvedValue({}),
    };
    mockQueryBuilder = {
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      addGroupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn(),
    };
    groupRepository = {
      createQueryBuilder: jest.fn(() => mockQueryBuilder),
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      exist: jest.fn(),
      update: jest.fn(),
    };
    enrollmentRepository = { find: jest.fn().mockResolvedValue([]) };
    const accountRepository = { find: jest.fn().mockResolvedValue([]), findOne: jest.fn().mockResolvedValue(null) };
    studentStatsRepository = { find: jest.fn().mockResolvedValue([]), save: jest.fn().mockResolvedValue([]) };
    hiddenGroupRepository = { find: jest.fn().mockResolvedValue([]) };
    groupAccessPolicy = mockGroupAccessPolicy({
      lecturerAccountId: jest.fn(async (subject: SessionSubject) =>
        userRolesService.findAccountIdForRole(subject.userId, LECTURER_ROLE_NAME)),
      studentAccountId: jest.fn(async (subject: SessionSubject) =>
        userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME)),
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupsService,
        { provide: SessionService, useValue: mockSessionService },
        { provide: UserRolesService, useValue: mockUserRolesService },
        { provide: EnrollmentCodesService, useValue: mockEnrollmentCodesService },
        { provide: ShopItemsService, useValue: mockShopItemsService },
        { provide: BacklogService, useValue: mockBacklogService },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(AccountEntity), useValue: accountRepository },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: getRepositoryToken(StudentStatsEntity), useValue: studentStatsRepository },
        { provide: getRepositoryToken(HiddenGroupEntity), useValue: hiddenGroupRepository },
        { provide: GroupAccessPolicy, useValue: groupAccessPolicy },
      ],
    }).compile();
    service = module.get<GroupsService>(GroupsService);
    sessionService = module.get(SessionService);
    userRolesService = module.get(UserRolesService);
    enrollmentCodesService = module.get(EnrollmentCodesService);
    userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
      async (userId, _organizationId, role) => userRolesService.findAccountIdForRole(userId, role),
    );
  });

  describe('getUserGroups', () => {
    it('should return empty array if no valid session subject is found', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      const result = await service.getUserGroups(mockRequest);
      expect(result).toEqual({ statusCode: GROUP_API_JSON_STATUS_OK, groups: [] });
      expect(sessionService.resolveSubjectFromRequest).toHaveBeenCalledWith(mockRequest);
    });

    it('should pass optional auth body token to session resolution', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(
        service.updateShopStatus(mockRequest, 100001, { shopOpen: true, auth: 'plain-token' }),
      ).rejects.toThrow('Missing or invalid session');
      expect(sessionService.resolveSubjectFromRequest).toHaveBeenCalledWith(
        mockRequest,
        'plain-token',
      );
    });

    it('should return empty array if user has neither student nor lecturer roles', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(null);
      mockQueryBuilder.getRawMany.mockResolvedValue([]);
      const result = await service.getUserGroups(mockRequest);
      expect(result).toEqual({ statusCode: GROUP_API_JSON_STATUS_OK, groups: [] });
    });

    it('should fetch and map enrolled groups into myGroups when user is student', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockImplementation(async (_userId, role) => {
        if (role === STUDENT_ROLE_NAME) {
          return 10;
        }
        return null;
      });
      mockQueryBuilder.getRawMany.mockResolvedValue([
        {
          id: 5,
          name: 'Math 101',
          image_ref: 'img_uuid',
          description: 'Basic math',
          teacher_name: 'John',
          teacher_surname: 'Doe',
          is_owner: false,
          is_enrolled: true,
          currency: 'coins',
          currency_emoji: '🪙',
          shop_open: true,
          lives_enabled: false,
          lives: 3,
          starting_lives: null,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: false,
        },
        {
          id: 6,
          name: 'Other course',
          image_ref: null,
          description: null,
          teacher_name: 'Jane',
          teacher_surname: 'Smith',
          is_owner: false,
          is_enrolled: false,
          currency: null,
          currency_emoji: null,
        },
      ]);
      const result = await service.getUserGroups(mockRequest);
      expect(mockQueryBuilder.orderBy).toHaveBeenCalledWith('group.name', 'ASC');
      expect(result).toEqual({
        statusCode: GROUP_API_JSON_STATUS_OK,
        groups: [
          {
            id: 5 + GROUP_RESPONSE_GROUP_ID_OFFSET,
            groupName: 'Math 101',
            subjectName: '',
            bannerId: 'img_uuid',
            lecturers: 'John Doe',
            lecturerAvatarUrl: null,
            description: 'Basic math',
            currency: 'coins',
            currencyEmoji: '🪙',
            shopOpen: true,
            livesEnabled: false,
            lives: 3,
            startingLives: null,
            livesLabel: null,
            livesIcon: null,
            livesShopEnabled: false,
            shopOpensAt: null,
            rankShowMemberAvatars: false,
            isHidden: false,
          },
        ],
      });
    });

    it('should split catalog into myGroups and otherGroups within the same organization', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(2));
      userRolesService.findAccountIdForRole.mockImplementation(async (_userId, role) => {
        if (role === LECTURER_ROLE_NAME) {
          return 30;
        }
        return null;
      });
      mockQueryBuilder.getRawMany.mockResolvedValue([
        {
          id: 1,
          name: 'Owned',
          image_ref: null,
          description: null,
          teacher_name: 'Ann',
          teacher_surname: 'Lee',
          is_owner: true,
          is_enrolled: false,
          currency: null,
          currency_emoji: null,
          shop_open: true,
          lives_enabled: false,
          lives: 3,
          starting_lives: null,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: false,
        },
        {
          id: 2,
          name: 'Foreign',
          image_ref: null,
          description: null,
          teacher_name: 'Bob',
          teacher_surname: 'Kay',
          is_owner: false,
          is_enrolled: false,
          currency: null,
          currency_emoji: null,
          shop_open: true,
          lives_enabled: false,
          lives: 3,
          starting_lives: null,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: false,
        },
      ]);
      const result = await service.getGroupsCatalog(mockRequest);
      expect(result.myGroups).toHaveLength(1);
      expect(result.otherGroups).toHaveLength(1);
      expect(result.myGroups[0].groupName).toBe('Owned');
      expect(result.otherGroups[0].groupName).toBe('Foreign');
    });

    it('should return empty catalog when session has no organizationId', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(3, null));
      const result = await service.getGroupsCatalog(mockRequest);
      expect(result).toEqual({ statusCode: GROUP_API_JSON_STATUS_OK, myGroups: [], otherGroups: [] });
      expect(mockQueryBuilder.getRawMany).not.toHaveBeenCalled();
    });

    it('should include enrollment join when user has student role', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(3));
      userRolesService.findAccountIdForRole.mockImplementation(async (_userId, role) => {
        if (role === LECTURER_ROLE_NAME) {
          return 40;
        }
        if (role === STUDENT_ROLE_NAME) {
          return 50;
        }
        return null;
      });
      mockQueryBuilder.getRawMany.mockResolvedValue([]);
      await service.getGroupsCatalog(mockRequest);
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'account.organization_id = :organizationId',
        { organizationId: 1 },
      );
      expect(mockQueryBuilder.setParameter).toHaveBeenCalledWith('lecturerId', 40);
      expect(mockQueryBuilder.leftJoin).toHaveBeenCalledTimes(4);
    });

    it('should use empty string fallback if lecturer name is missing', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockImplementation(async (_userId, role) => {
        if (role === LECTURER_ROLE_NAME) {
          return 20;
        }
        return null;
      });
      mockQueryBuilder.getRawMany.mockResolvedValue([
        {
          id: 1,
          name: 'Programming',
          image_ref: null,
          description: null,
          teacher_name: null,
          teacher_surname: null,
          is_owner: true,
          is_enrolled: false,
          currency: null,
          currency_emoji: null,
          shop_open: true,
          lives_enabled: false,
          lives: 3,
          starting_lives: null,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: false,
        },
      ]);
      const result = await service.getUserGroups(mockRequest);
      expect(result.groups[0].lecturers).toBe('');
    });

    it('should return existing enrollment code for group owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({
        id: 1,
        teacherAccountId: 10,
      });
      enrollmentCodesService.findLatestActiveCode.mockResolvedValue({
        id: 5,
        groupId: 1,
        code: 'ABC123',
      } as never);

      const result = await service.getAccessCodeForGroup(mockRequest, 100001);

      expect(result.code).toBe('ABC123');
      expect(result.groupId).toBe(100001);
    });
  });

  describe('updateShopStatus', () => {
    it('should update shopOpen flag when user is owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({
        id: 1,
        teacherAccountId: 10,
      });
      groupRepository.update = jest.fn().mockResolvedValue({ affected: 1 });

      const result = await service.updateShopStatus(mockRequest, 100001, { shopOpen: false });

      expect(groupRepository.update).toHaveBeenCalledWith({ id: 1 }, { shopOpen: false });
      expect(result).toEqual({
        statusCode: GROUP_API_JSON_STATUS_OK,
        group: 100001,
        updated: true,
      });
    });

    it('should throw UnauthorizedException if subject not resolved', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.updateShopStatus(mockRequest, 100001, { shopOpen: true }))
        .rejects.toThrow('Missing or invalid session');
    });

    it('should throw BadRequestException for invalid group ID', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      
      // Pass an invalid group ID (below offset)
      await expect(service.updateShopStatus(mockRequest, 999, { shopOpen: true }))
        .rejects.toThrow('Invalid group ID');
    });

    it('should throw ForbiddenException if group not found or not owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue(null);

      await expect(service.updateShopStatus(mockRequest, 100001, { shopOpen: true }))
        .rejects.toThrow('Not authorized to manage this group');
    });
  });

  describe('updateLivesConfig', () => {
    it('should update lives config when user is owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({
        id: 1,
        teacherAccountId: 10,
      });
      groupRepository.update = jest.fn().mockResolvedValue({ affected: 1 });

      const result = await service.updateLivesConfig(
        mockRequest,
        100001,
        { livesEnabled: true, lives: 5, livesLabel: 'Tarcze', livesShopEnabled: true },
      );

      expect(groupRepository.update).toHaveBeenCalledWith(
        { id: 1 },
        { livesEnabled: true, lives: 5, livesLabel: 'Tarcze', livesShopEnabled: true },
      );
      expect(result).toEqual({
        statusCode: GROUP_API_JSON_STATUS_OK,
        group: 100001,
        updated: true,
      });
    });

    it('should return updated: false when no fields are provided', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({
        id: 1,
        teacherAccountId: 10,
      });

      const result = await service.updateLivesConfig(mockRequest, 100001, {});

      expect(result.updated).toBe(false);
    });

    it('should throw UnauthorizedException if subject not resolved', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(
        service.updateLivesConfig(mockRequest, 100001, { livesEnabled: true }),
      ).rejects.toThrow('Missing or invalid session');
    });

    it('should throw ForbiddenException if not lecturer', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(null);
      await expect(
        service.updateLivesConfig(mockRequest, 100001, { livesEnabled: true }),
      ).rejects.toThrow('Requires lecturer privileges');
    });

    it('should throw ForbiddenException if group not found or not owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateLivesConfig(mockRequest, 100001, { livesEnabled: true }),
      ).rejects.toThrow('Not authorized to manage this group');
    });

    it('should persist startingLives when provided', async () => {
      // Arrange
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10, lives: 5, startingLives: null });
      groupRepository.update = jest.fn().mockResolvedValue({ affected: 1 });

      // Act
      const result = await service.updateLivesConfig(
        mockRequest,
        100001,
        { startingLives: 3 }
      );

      // Assert
      expect(groupRepository.update).toHaveBeenCalledWith({ id: 1 }, { startingLives: 3 });
      expect(result).toEqual({
        statusCode: GROUP_API_JSON_STATUS_OK,
        group: 100001,
        updated: true,
      });
    });

    it('should throw BadRequestException when startingLives exceeds lives cap', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10, lives: 3, startingLives: null });

      await expect(
        service.updateLivesConfig(mockRequest, 100001, { startingLives: 5 })
      ).rejects.toThrow('startingLives must not exceed lives (max cap)');
    });

    it('should clamp student lives when lives limit is updated', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10, lives: 5, startingLives: null });
      groupRepository.update = jest.fn().mockResolvedValue({ affected: 1 });
      enrollmentRepository.find.mockResolvedValue([{ id: 50 }]);
      studentStatsRepository.find.mockResolvedValue([{ id: 100, enrollmentId: 50, lives: 5 }]);
      studentStatsRepository.save.mockResolvedValue({});

      await service.updateLivesConfig(mockRequest, 100001, { lives: 3 });

      expect(studentStatsRepository.save).toHaveBeenCalledWith([{ id: 100, enrollmentId: 50, lives: 3 }]);
    });
  });

  describe('getLivesConfig', () => {
    it('should return config when user is owner', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockImplementation(async (userId, role) => {
        if (role === LECTURER_ROLE_NAME) return 10;
        return null;
      });
      jest.spyOn(service as any, 'fetchAllGroupsWithMembershipFlags').mockResolvedValue([{
        is_owner: true,
        is_enrolled: false,
        lives_enabled: true,
        lives: 5,
        starting_lives: 3,
        lives_label: 'Serca',
        lives_icon: 'heart.png',
        lives_shop_enabled: false,
      }]);

      const result = await service.getLivesConfig(mockRequest, 100001);

      expect(result).toEqual({
        livesEnabled: true,
        livesMax: 5,
        startingLives: 3,
        livesLabel: 'Serca',
        livesIcon: 'heart.png',
        livesShopEnabled: false,
      });
    });

    it('should return config when user is enrolled student', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockImplementation(async (userId, role) => {
        if (role === STUDENT_ROLE_NAME) return 20;
        return null;
      });
      jest.spyOn(service as any, 'fetchAllGroupsWithMembershipFlags').mockResolvedValue([{
        is_owner: false,
        is_enrolled: true,
        lives_enabled: false,
        lives: null,
        starting_lives: null,
        lives_label: null,
        lives_icon: null,
        lives_shop_enabled: false,
      }]);

      const result = await service.getLivesConfig(mockRequest, 100001);

      expect(result.livesEnabled).toBe(false);
    });

    it('should throw ForbiddenException for authenticated non-member', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(null);
      jest.spyOn(service as any, 'fetchAllGroupsWithMembershipFlags').mockResolvedValue([{
        is_owner: false,
        is_enrolled: false,
      }]);

      await expect(service.getLivesConfig(mockRequest, 100001))
        .rejects.toThrow('Access denied');
    });

    it('should throw UnauthorizedException if subject not resolved', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.getLivesConfig(mockRequest, 100001))
        .rejects.toThrow('Missing or invalid session');
    });
  });

  describe('createGroup', () => {
    it('should throw BadRequestException when startingLives exceeds lives cap', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      
      await expect(
        service.createGroup(mockRequest, {
          group: { name: 'Test Group', lives: 3, startingLives: 5 }
        })
      ).rejects.toThrow('startingLives must not exceed lives (max cap)');
    });
  });

  describe('updateGroup', () => {
    it('should throw BadRequestException when startingLives exceeds lives cap', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      userRolesService.findAccountIdForRole.mockResolvedValue(10);
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10, lives: 3, startingLives: null });

      await expect(
        service.updateGroup(mockRequest, 100001, {
          group: { startingLives: 5 }
        })
      ).rejects.toThrow('startingLives must not exceed lives (max cap)');
    });
  });

  describe('updateGroupMembersManage', () => {
    it('rejects a teacherAccountId that is not a lecturer in the group organization', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10 });
      groupAccessPolicy.assertCanManageGroup.mockResolvedValue(10);
      groupAccessPolicy.groupOrganizationId.mockResolvedValue(1);
      const manager = {
        findOne: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      };
      groupRepository.manager = {
        transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
      };

      await expect(
        service.updateGroupMembersManage(mockRequest, 100001, { teacherAccountId: 99 }),
      ).rejects.toThrow('teacherAccountId must be a lecturer in this organization');
    });

    it('rejects addStudentAccountIds that are not students in the group organization', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1));
      groupRepository.findOne.mockResolvedValue({ id: 1, teacherAccountId: 10 });
      groupAccessPolicy.assertCanManageGroup.mockResolvedValue(10);
      groupAccessPolicy.groupOrganizationId.mockResolvedValue(1);
      const manager = {
        findOne: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      };
      groupRepository.manager = {
        transaction: jest.fn(async (cb: (m: typeof manager) => Promise<unknown>) => cb(manager)),
      };

      await expect(
        service.updateGroupMembersManage(mockRequest, 100001, { addStudentAccountIds: [55] }),
      ).rejects.toThrow('addStudentAccountIds must be students in this organization');
    });
  });

  describe('hidden groups flag in getGroupsCatalog', () => {
    it('marks hidden myGroups for the matching account and keeps otherGroups unhidden', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(mockSubject(1, 1));
      userRolesService.findAccountIdForRole.mockImplementation(async (_uid, role) =>
        role === STUDENT_ROLE_NAME ? 20 : null);
      mockQueryBuilder.getRawMany.mockResolvedValue([
        {
          id: 1,
          name: 'Hidden Group',
          subject_name: 'Subj',
          image_ref: null,
          description: null,
          currency: null,
          currency_emoji: null,
          teacher_nickname: 'Prof',
          teacher_name: 'Jan',
          teacher_surname: 'Kowalski',
          teacher_show_nickname: true,
          teacher_avatar_url: null,
          shop_open: true,
          shop_opens_at: null,
          rank_show_member_avatars: true,
          lives_enabled: true,
          lives: 3,
          starting_lives: 3,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: true,
          is_owner: false,
          is_enrolled: true,
        },
        {
          id: 2,
          name: 'Visible Group',
          subject_name: 'Subj 2',
          image_ref: null,
          description: null,
          currency: null,
          currency_emoji: null,
          teacher_nickname: 'Prof',
          teacher_name: 'Jan',
          teacher_surname: 'Kowalski',
          teacher_show_nickname: true,
          teacher_avatar_url: null,
          shop_open: true,
          shop_opens_at: null,
          rank_show_member_avatars: true,
          lives_enabled: true,
          lives: 3,
          starting_lives: 3,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: true,
          is_owner: false,
          is_enrolled: true,
        },
        {
          id: 3,
          name: 'Other Group',
          subject_name: 'Subj 3',
          image_ref: null,
          description: null,
          currency: null,
          currency_emoji: null,
          teacher_nickname: 'Prof',
          teacher_name: 'Jan',
          teacher_surname: 'Kowalski',
          teacher_show_nickname: true,
          teacher_avatar_url: null,
          shop_open: true,
          shop_opens_at: null,
          rank_show_member_avatars: true,
          lives_enabled: true,
          lives: 3,
          starting_lives: 3,
          lives_label: null,
          lives_icon: null,
          lives_shop_enabled: true,
          is_owner: false,
          is_enrolled: false,
        },
      ]);
      hiddenGroupRepository.find.mockResolvedValue([
        { accountId: 20, groupId: 1 },
        { accountId: 20, groupId: 3 },
      ]);
      const actual = await service.getGroupsCatalog(mockRequest);
      expect(actual.myGroups).toHaveLength(2);
      expect(actual.myGroups[0]).toMatchObject({ id: GROUP_RESPONSE_GROUP_ID_OFFSET + 1, isHidden: true });
      expect(actual.myGroups[1]).toMatchObject({ id: GROUP_RESPONSE_GROUP_ID_OFFSET + 2, isHidden: false });
      expect(actual.otherGroups).toHaveLength(1);
      expect(actual.otherGroups[0]).toMatchObject({ id: GROUP_RESPONSE_GROUP_ID_OFFSET + 3, isHidden: false });
    });
  });
});
