import { GroupAccessPolicy } from './group-access-policy.service';

export type GroupAccessPolicyMock = {
  [K in keyof GroupAccessPolicy]: jest.Mock;
};

export function mockGroupAccessPolicy(
  overrides: Partial<Record<keyof GroupAccessPolicy, jest.Mock>> = {},
): GroupAccessPolicyMock {
  return {
    isSuper: jest.fn().mockReturnValue(false),
    isOrgAdmin: jest.fn().mockReturnValue(false),
    lecturerAccountId: jest.fn().mockResolvedValue(null),
    studentAccountId: jest.fn().mockResolvedValue(null),
    groupOrganizationId: jest.fn().mockResolvedValue(1),
    assertCanManageGroup: jest.fn().mockResolvedValue(10),
    assertCanReadGroup: jest.fn().mockResolvedValue(undefined),
    canManageGroup: jest.fn().mockResolvedValue(false),
    canReadGroup: jest.fn().mockResolvedValue(false),
    isStaffInSessionOrg: jest.fn().mockResolvedValue(false),
    ...overrides,
  } as GroupAccessPolicyMock;
}
