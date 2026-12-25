import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { mockGroupAccessPolicy } from '../auth/access/group-access-policy.test-utils';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService } from '../auth/session/session.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { LECTURER_ROLE_NAME, STUDENT_ROLE_NAME } from '../constants/role-name-constants';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { UserRolesService } from '../user-roles/user-roles-service';
import { StudentProfileService } from './student-profile-service';

const INTERNAL_GROUP_ID = 7;
const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + INTERNAL_GROUP_ID;
const ORGANIZATION_ID = 3;
const STUDENT_ACCOUNT_ID = 42;
const OTHER_STUDENT_ACCOUNT_ID = 99;
const ENROLLMENT_ID = 15;

function buildEnrollment(overrides: Partial<EnrollmentEntity> = {}): EnrollmentEntity {
  return Object.assign(new EnrollmentEntity(), {
    id: ENROLLMENT_ID,
    groupId: INTERNAL_GROUP_ID,
    studentAccountId: STUDENT_ACCOUNT_ID,
    bio: null,
    ...overrides,
  });
}

describe('StudentProfileService', () => {
  let service: StudentProfileService;
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let userRolesService: {
    userHasRole: jest.Mock;
    userHasRoleInOrganization: jest.Mock;
    findAccountIdForRole: jest.Mock;
    findAccountIdForRoleInOrganization: jest.Mock;
  };
  let dataSource: { query: jest.Mock };
  let enrollmentRepository: { findOne: jest.Mock; save: jest.Mock };
  let groupRepository: { exist: jest.Mock };
  let groupAccessPolicy: ReturnType<typeof mockGroupAccessPolicy>;
  const mockRequest = { headers: {} } as unknown as Request;

  beforeEach(async () => {
    sessionService = {
      resolveSubjectFromRequest: jest.fn().mockResolvedValue({
        userId: 1,
        sessionId: 1,
        activeRole: STUDENT_ROLE_NAME,
        organizationId: ORGANIZATION_ID,
      }),
    };
    userRolesService = {
      userHasRole: jest.fn().mockResolvedValue(false),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
      findAccountIdForRole: jest.fn(async (_userId: number, roleName: string) =>
        roleName === STUDENT_ROLE_NAME ? STUDENT_ACCOUNT_ID : null),
      findAccountIdForRoleInOrganization: jest.fn(async (_userId: number, _orgId: number, roleName: string) =>
        roleName === STUDENT_ROLE_NAME ? STUDENT_ACCOUNT_ID : null),
    };
    dataSource = { query: jest.fn() };
    enrollmentRepository = {
      findOne: jest.fn().mockResolvedValue(buildEnrollment()),
      save: jest.fn(async (enrollment: EnrollmentEntity) => enrollment),
    };
    groupRepository = { exist: jest.fn().mockResolvedValue(true) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentProfileService,
        { provide: SessionService, useValue: sessionService },
        { provide: UserRolesService, useValue: userRolesService },
        { provide: getDataSourceToken(), useValue: dataSource },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollmentRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        {
          provide: GroupAccessPolicy,
          useValue: mockGroupAccessPolicy({
            studentAccountId: jest.fn(async (subject) => {
              if (subject.organizationId != null) {
                return userRolesService.findAccountIdForRoleInOrganization(
                  subject.userId,
                  subject.organizationId,
                  STUDENT_ROLE_NAME,
                );
              }
              return userRolesService.findAccountIdForRole(subject.userId, STUDENT_ROLE_NAME);
            }),
            canManageGroup: jest.fn().mockResolvedValue(false),
          }),
        },
      ],
    }).compile();
    service = module.get<StudentProfileService>(StudentProfileService);
  });

  describe('getStudentProfile', () => {
    it('returns Unauthorized when session is missing', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      const actual = await service.getStudentProfile(mockRequest, PUBLIC_GROUP_ID);
      expect(actual).toEqual({ error: 'Unauthorized' });
    });

    it('prevents a student from reading another student profile', async () => {
      userRolesService.findAccountIdForRole.mockImplementation(async (_userId: number, roleName: string) => {
        if (roleName === LECTURER_ROLE_NAME) {
          return null;
        }
        return STUDENT_ACCOUNT_ID;
      });
      const actual = await service.getStudentProfile(mockRequest, PUBLIC_GROUP_ID, OTHER_STUDENT_ACCOUNT_ID);
      expect(actual).toEqual({ error: 'Unauthorized' });
    });

    it('maps bio and earnedBadges.isSecret for the owning student profile', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          {
            enrollmentId: ENROLLMENT_ID,
            studentAccountId: STUDENT_ACCOUNT_ID,
            nickname: 'PlayerOne',
            name: 'Jan',
            surname: 'Kowalski',
            avatarId: 1,
            avatarUrl: null,
            bio: 'Pasjonat algorytmów.',
            currency: 50,
            totalEarned: 100,
            rankId: null,
            rankName: null,
            groupCurrency: 'Złoto',
            groupCurrencyEmoji: '🪙',
            lives: 3,
            livesIcon: 1,
            livesEnabled: true,
            shopOpen: true,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 1,
            name: 'Pierwsze kroki',
            icon: '🏅',
            rarity: 'common',
            tierId: 11,
            tierName: 'Zwykła',
            tierColor: '#00eeff',
            tierDisplayOrder: 0,
            storyDescription: null,
            educationalDescription: 'Opis',
            rewardAmount: 10,
            isSecret: false,
          },
          {
            id: 2,
            name: 'Ukryty mistrz',
            icon: '🦉',
            rarity: 'epic',
            tierId: null,
            tierName: null,
            tierColor: null,
            tierDisplayOrder: null,
            storyDescription: 'Tajemnica',
            educationalDescription: 'Sekret',
            rewardAmount: 42,
            isSecret: true,
          },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { type: 'SHOP_PURCHASE', value: '{}' },
          { type: 'ITEM_USED', value: '{}' },
          { type: 'LIVES_CHANGED', value: JSON.stringify({ delta: -1 }) },
        ]);
      const actual = await service.getStudentProfile(mockRequest, PUBLIC_GROUP_ID);
      expect(dataSource.query).toHaveBeenCalledTimes(4);
      expect('error' in actual).toBe(false);
      if (!('error' in actual)) {
        expect(actual.bio).toBe('Pasjonat algorytmów.');
        expect(actual.badgesCount).toBe(2);
        expect(actual.purchasedItemsCount).toBe(1);
        expect(actual.usedItemsCount).toBe(1);
        expect(actual.lostLivesCount).toBe(1);
        expect(actual.earnedBadges).toEqual([
          expect.objectContaining({
            id: 1,
            name: 'Pierwsze kroki',
            tierId: 11,
            tier: { id: 11, name: 'Zwykła', color: '#00eeff', displayOrder: 0 },
            isSecret: false,
          }),
          expect.objectContaining({
            id: 2,
            name: 'Ukryty mistrz',
            tierId: null,
            tier: null,
            isSecret: true,
          }),
        ]);
      }
    });

    it('returns bio as null when the enrollment has no bio yet', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          {
            enrollmentId: ENROLLMENT_ID,
            studentAccountId: STUDENT_ACCOUNT_ID,
            nickname: 'PlayerOne',
            name: 'Jan',
            surname: 'Kowalski',
            avatarId: 1,
            avatarUrl: null,
            bio: null,
            currency: 0,
            totalEarned: 0,
            rankId: null,
            rankName: null,
            groupCurrency: null,
            groupCurrencyEmoji: null,
            lives: 3,
            livesIcon: null,
            livesEnabled: true,
            shopOpen: true,
          },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      const actual = await service.getStudentProfile(mockRequest, PUBLIC_GROUP_ID);
      expect('error' in actual).toBe(false);
      if (!('error' in actual)) {
        expect(actual.bio).toBeNull();
      }
    });
  });

  describe('upsertOwnBio', () => {
    it('rejects unauthenticated callers with 401 Unauthorized', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Cześć' })).rejects.toThrow(
        UnauthorizedException);
      expect(enrollmentRepository.save).not.toHaveBeenCalled();
    });

    it('throws 404 NotFound when the group does not exist', async () => {
      groupRepository.exist.mockResolvedValue(false);
      await expect(service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Cześć' })).rejects.toThrow(
        NotFoundException);
      expect(enrollmentRepository.save).not.toHaveBeenCalled();
    });

    it('rejects callers without a student account with 403 Forbidden', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(null);
      await expect(service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Cześć' })).rejects.toThrow(
        ForbiddenException);
      expect(enrollmentRepository.findOne).not.toHaveBeenCalled();
    });

    it('rejects a student not enrolled in the group with 403 Forbidden', async () => {
      enrollmentRepository.findOne.mockResolvedValue(null);
      await expect(service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Cześć' })).rejects.toThrow(
        ForbiddenException);
      expect(enrollmentRepository.save).not.toHaveBeenCalled();
    });

    it('creates and updates bio for the authenticated enrolled student using internal group id', async () => {
      const enrollment = buildEnrollment({ bio: null });
      enrollmentRepository.findOne.mockResolvedValue(enrollment);
      const actualCreated = await service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Pierwsze bio' });
      expect(userRolesService.findAccountIdForRoleInOrganization).toHaveBeenCalledWith(
        1,
        ORGANIZATION_ID,
        STUDENT_ROLE_NAME);
      expect(enrollmentRepository.findOne).toHaveBeenCalledWith({
        where: { groupId: INTERNAL_GROUP_ID, studentAccountId: STUDENT_ACCOUNT_ID },
      });
      expect(actualCreated).toEqual({ bio: 'Pierwsze bio' });
      const actualEdited = await service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Zaktualizowane bio' });
      expect(actualEdited).toEqual({ bio: 'Zaktualizowane bio' });
      expect(enrollmentRepository.save).toHaveBeenCalledTimes(2);
    });

    it('clears bio to null when dto.bio is null', async () => {
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment({ bio: 'Stare bio' }));
      const actual = await service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: null });
      expect(actual).toEqual({ bio: null });
      expect(enrollmentRepository.save).toHaveBeenCalledWith(expect.objectContaining({ bio: null }));
    });

    it('falls back to findAccountIdForRole when session has no organizationId', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 1,
        sessionId: 1,
        activeRole: STUDENT_ROLE_NAME,
        organizationId: null,
      });
      const actual = await service.upsertOwnBio(mockRequest, PUBLIC_GROUP_ID, { bio: 'Bez org' });
      expect(userRolesService.findAccountIdForRole).toHaveBeenCalledWith(1, STUDENT_ROLE_NAME);
      expect(actual).toEqual({ bio: 'Bez org' });
    });
  });

  describe('deleteOwnBio', () => {
    it('rejects unauthenticated callers with 401 Unauthorized', async () => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.deleteOwnBio(mockRequest, PUBLIC_GROUP_ID)).rejects.toThrow(UnauthorizedException);
    });

    it('throws 404 NotFound when the group does not exist', async () => {
      groupRepository.exist.mockResolvedValue(false);
      await expect(service.deleteOwnBio(mockRequest, PUBLIC_GROUP_ID)).rejects.toThrow(NotFoundException);
    });

    it('rejects a student not enrolled in the group with 403 Forbidden', async () => {
      enrollmentRepository.findOne.mockResolvedValue(null);
      await expect(service.deleteOwnBio(mockRequest, PUBLIC_GROUP_ID)).rejects.toThrow(ForbiddenException);
    });

    it('clears an existing bio to null and persists the enrollment', async () => {
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment({ bio: 'Do usunięcia' }));
      const actual = await service.deleteOwnBio(mockRequest, PUBLIC_GROUP_ID);
      expect(actual).toEqual({ bio: null });
      expect(enrollmentRepository.save).toHaveBeenCalledWith(expect.objectContaining({ id: ENROLLMENT_ID, bio: null }));
    });

    it('succeeds idempotently without saving when bio is already null', async () => {
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment({ bio: null }));
      const actual = await service.deleteOwnBio(mockRequest, PUBLIC_GROUP_ID);
      expect(actual).toEqual({ bio: null });
      expect(enrollmentRepository.save).not.toHaveBeenCalled();
    });
  });
});
