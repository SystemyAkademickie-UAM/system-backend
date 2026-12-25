import { ForbiddenException } from '@nestjs/common';

import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../../constants/role-name-constants';
import type { SessionSubject } from '../session/session.service';
import { GroupAccessPolicy } from './group-access-policy.service';

const ORG_A = 10;
const ORG_B = 20;
const GROUP_A_ID = 1;
const GROUP_B_ID = 2;
const LECTURER_A_ACCOUNT = 100;
const LECTURER_B_ACCOUNT = 200;
const STUDENT_A_ACCOUNT = 300;
const ADMIN_A_USER = 11;
const LECTURER_A_USER = 12;
const STUDENT_A_USER = 13;
const ADMIN_B_USER = 21;
const MULTI_ADMIN_STUDENT_USER = 31;
const MULTI_LECTURER_STUDENT_USER = 32;
const SUPER_USER = 99;

function subject(
  userId: number,
  organizationId: number | null,
  activeRole: string | null,
): SessionSubject {
  return { userId, organizationId, activeRole, sessionId: 1 };
}

describe('GroupAccessPolicy', () => {
  let policy: GroupAccessPolicy;
  let userRolesService: {
    userHasRole: jest.Mock;
    userHasRoleInOrganization: jest.Mock;
    findAccountIdForRole: jest.Mock;
    findAccountIdForRoleInOrganization: jest.Mock;
  };
  let groupRepository: { findOne: jest.Mock };
  let accountRepository: { findOne: jest.Mock };
  let enrollmentRepository: { exist: jest.Mock };

  beforeEach(() => {
    userRolesService = {
      userHasRole: jest.fn().mockResolvedValue(false),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
      findAccountIdForRole: jest.fn().mockResolvedValue(null),
      findAccountIdForRoleInOrganization: jest.fn().mockResolvedValue(null),
    };
    groupRepository = {
      findOne: jest.fn(async ({ where: { id } }: { where: { id: number } }) => {
        if (id === GROUP_A_ID) {
          return { id: GROUP_A_ID, teacherAccountId: LECTURER_A_ACCOUNT };
        }
        if (id === GROUP_B_ID) {
          return { id: GROUP_B_ID, teacherAccountId: LECTURER_B_ACCOUNT };
        }
        return null;
      }),
    };
    accountRepository = {
      findOne: jest.fn(async ({ where: { id } }: { where: { id: number } }) => {
        if (id === LECTURER_A_ACCOUNT) {
          return { id: LECTURER_A_ACCOUNT, organizationId: ORG_A };
        }
        if (id === LECTURER_B_ACCOUNT) {
          return { id: LECTURER_B_ACCOUNT, organizationId: ORG_B };
        }
        return null;
      }),
    };
    enrollmentRepository = { exist: jest.fn().mockResolvedValue(false) };
    policy = new GroupAccessPolicy(
      userRolesService as never,
      groupRepository as never,
      accountRepository as never,
      enrollmentRepository as never,
    );
  });

  describe('isSuper / isOrgAdmin', () => {
    it('isSuper only when activeRole is super', () => {
      expect(policy.isSuper(subject(SUPER_USER, ORG_A, SUPER_ROLE_NAME))).toBe(true);
      expect(policy.isSuper(subject(SUPER_USER, ORG_A, ADMINISTRATOR_ROLE_NAME))).toBe(false);
      expect(policy.isSuper(subject(SUPER_USER, ORG_A, null))).toBe(false);
    });

    it('isOrgAdmin requires active administrator and matching organization', () => {
      expect(policy.isOrgAdmin(subject(ADMIN_A_USER, ORG_A, ADMINISTRATOR_ROLE_NAME), ORG_A)).toBe(true);
      expect(policy.isOrgAdmin(subject(ADMIN_A_USER, ORG_A, ADMINISTRATOR_ROLE_NAME), ORG_B)).toBe(false);
      expect(policy.isOrgAdmin(subject(ADMIN_A_USER, ORG_A, STUDENT_ROLE_NAME), ORG_A)).toBe(false);
      expect(policy.isOrgAdmin(subject(ADMIN_A_USER, ORG_A, null), ORG_A)).toBe(false);
    });
  });

  describe('account lookups honor activeRole', () => {
    it('lecturerAccountId is null when activeRole is student', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === LECTURER_ROLE_NAME ? LECTURER_A_ACCOUNT : STUDENT_A_ACCOUNT,
      );
      await expect(
        policy.lecturerAccountId(subject(MULTI_LECTURER_STUDENT_USER, ORG_A, STUDENT_ROLE_NAME)),
      ).resolves.toBeNull();
      await expect(
        policy.studentAccountId(subject(MULTI_LECTURER_STUDENT_USER, ORG_A, STUDENT_ROLE_NAME)),
      ).resolves.toBe(STUDENT_A_ACCOUNT);
    });

    it('studentAccountId is null when activeRole is administrator', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === STUDENT_ROLE_NAME ? STUDENT_A_ACCOUNT : null,
      );
      await expect(
        policy.studentAccountId(subject(MULTI_ADMIN_STUDENT_USER, ORG_A, ADMINISTRATOR_ROLE_NAME)),
      ).resolves.toBeNull();
    });
  });

  describe('assertCanManageGroup', () => {
    it('allows the owning lecturer', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === LECTURER_ROLE_NAME ? LECTURER_A_ACCOUNT : null,
      );
      await expect(
        policy.assertCanManageGroup(subject(LECTURER_A_USER, ORG_A, LECTURER_ROLE_NAME), GROUP_A_ID),
      ).resolves.toBe(LECTURER_A_ACCOUNT);
    });

    it('denies a lecturer of another group', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(LECTURER_A_ACCOUNT);
      await expect(
        policy.assertCanManageGroup(subject(LECTURER_A_USER, ORG_A, LECTURER_ROLE_NAME), GROUP_B_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies org A administrator on an org B group', async () => {
      await expect(
        policy.assertCanManageGroup(subject(ADMIN_A_USER, ORG_A, ADMINISTRATOR_ROLE_NAME), GROUP_B_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows org A administrator on an org A group', async () => {
      await expect(
        policy.assertCanManageGroup(subject(ADMIN_A_USER, ORG_A, ADMINISTRATOR_ROLE_NAME), GROUP_A_ID),
      ).resolves.toBe(LECTURER_A_ACCOUNT);
    });

    it('allows super by activeRole across organizations', async () => {
      await expect(
        policy.assertCanManageGroup(subject(SUPER_USER, ORG_A, SUPER_ROLE_NAME), GROUP_B_ID),
      ).resolves.toBe(LECTURER_B_ACCOUNT);
    });

    it('denies administrator+student with activeRole student even in own org', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === STUDENT_ROLE_NAME ? STUDENT_A_ACCOUNT : LECTURER_A_ACCOUNT,
      );
      userRolesService.userHasRoleInOrganization.mockResolvedValue(true);
      await expect(
        policy.assertCanManageGroup(
          subject(MULTI_ADMIN_STUDENT_USER, ORG_A, STUDENT_ROLE_NAME),
          GROUP_A_ID,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('null activeRole still allows super by held role', async () => {
      userRolesService.userHasRole.mockImplementation(
        async (_userId: number, role: string) => role === SUPER_ROLE_NAME,
      );
      await expect(
        policy.assertCanManageGroup(subject(SUPER_USER, ORG_A, null), GROUP_B_ID),
      ).resolves.toBe(LECTURER_B_ACCOUNT);
    });

    it('null activeRole never grants admin across organizations', async () => {
      userRolesService.userHasRole.mockResolvedValue(false);
      userRolesService.userHasRoleInOrganization.mockResolvedValue(true);
      await expect(
        policy.assertCanManageGroup(subject(ADMIN_A_USER, ORG_A, null), GROUP_B_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws Group not found for a missing group', async () => {
      await expect(
        policy.assertCanManageGroup(subject(LECTURER_A_USER, ORG_A, LECTURER_ROLE_NAME), 999),
      ).rejects.toMatchObject({ message: 'Group not found' });
    });
  });

  describe('assertCanReadGroup', () => {
    it('allows an enrolled student with activeRole student', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockImplementation(
        async (_userId: number, _orgId: number, role: string) =>
          role === STUDENT_ROLE_NAME ? STUDENT_A_ACCOUNT : null,
      );
      enrollmentRepository.exist.mockResolvedValue(true);
      await expect(
        policy.assertCanReadGroup(subject(STUDENT_A_USER, ORG_A, STUDENT_ROLE_NAME), GROUP_A_ID),
      ).resolves.toBeUndefined();
    });

    it('denies a student not enrolled in the group', async () => {
      userRolesService.findAccountIdForRoleInOrganization.mockResolvedValue(STUDENT_A_ACCOUNT);
      enrollmentRepository.exist.mockResolvedValue(false);
      await expect(
        policy.assertCanReadGroup(subject(STUDENT_A_USER, ORG_A, STUDENT_ROLE_NAME), GROUP_A_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies org B admin reading org A group', async () => {
      await expect(
        policy.assertCanReadGroup(subject(ADMIN_B_USER, ORG_B, ADMINISTRATOR_ROLE_NAME), GROUP_A_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('isStaffInSessionOrg', () => {
    it('is false for administrator+student with activeRole student', async () => {
      userRolesService.userHasRoleInOrganization.mockResolvedValue(true);
      await expect(
        policy.isStaffInSessionOrg(subject(MULTI_ADMIN_STUDENT_USER, ORG_A, STUDENT_ROLE_NAME)),
      ).resolves.toBe(false);
    });

    it('is true for active administrator in session org', async () => {
      await expect(
        policy.isStaffInSessionOrg(subject(ADMIN_A_USER, ORG_A, ADMINISTRATOR_ROLE_NAME)),
      ).resolves.toBe(true);
    });
  });
});
