import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { SessionService } from '../../auth/session/session.service';
import { ADMINISTRATOR_ROLE_NAME, SUPER_ROLE_NAME } from '../../constants/role-name-constants';
import { UserRolesService } from '../../user-roles/user-roles-service';
import { AdminGroupTemplatesAccessService } from './admin-group-templates-access.service';

describe('AdminGroupTemplatesAccessService', () => {
  let service: AdminGroupTemplatesAccessService;
  let mockSessionService: { resolveSubjectFromRequest: jest.Mock };
  let mockUserRolesService: { userHasRole: jest.Mock; userHasRoleInOrganization: jest.Mock };
  const mockRequest = {} as Request;

  beforeEach(async () => {
    mockSessionService = { resolveSubjectFromRequest: jest.fn() };
    mockUserRolesService = {
      userHasRole: jest.fn().mockResolvedValue(false),
      userHasRoleInOrganization: jest.fn().mockResolvedValue(false),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminGroupTemplatesAccessService,
        { provide: SessionService, useValue: mockSessionService },
        { provide: UserRolesService, useValue: mockUserRolesService },
      ],
    }).compile();
    service = module.get<AdminGroupTemplatesAccessService>(AdminGroupTemplatesAccessService);
  });

  describe('resolveActor', () => {
    it('throws UnauthorizedException when session is missing', async () => {
      mockSessionService.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(service.resolveActor(mockRequest)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('resolves super administrator regardless of session organization', async () => {
      mockSessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 1,
        organizationId: 1,
        activeRole: SUPER_ROLE_NAME,
        sessionId: 10,
      });
      mockUserRolesService.userHasRole.mockResolvedValue(true);
      const actualActor = await service.resolveActor(mockRequest);
      expect(actualActor).toEqual({ userId: 1, isSuperAdmin: true, organizationId: 1 });
      expect(mockUserRolesService.userHasRole).toHaveBeenCalledWith(1, SUPER_ROLE_NAME);
    });

    it('resolves organization administrator for the session organization', async () => {
      mockSessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 7,
        organizationId: 2,
        activeRole: ADMINISTRATOR_ROLE_NAME,
        sessionId: 11,
      });
      mockUserRolesService.userHasRoleInOrganization.mockResolvedValue(true);
      const actualActor = await service.resolveActor(mockRequest);
      expect(actualActor).toEqual({ userId: 7, isSuperAdmin: false, organizationId: 2 });
      expect(mockUserRolesService.userHasRoleInOrganization).toHaveBeenCalledWith(7, 2, ADMINISTRATOR_ROLE_NAME);
    });

    it('throws ForbiddenException when authenticated user has no administrator or super role', async () => {
      mockSessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 9,
        organizationId: 2,
        activeRole: 'lecturer',
        sessionId: 12,
      });
      await expect(service.resolveActor(mockRequest)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws ForbiddenException when non-super user has null session organizationId', async () => {
      mockSessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 9,
        organizationId: null,
        activeRole: ADMINISTRATOR_ROLE_NAME,
        sessionId: 13,
      });
      await expect(service.resolveActor(mockRequest)).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockUserRolesService.userHasRoleInOrganization).not.toHaveBeenCalled();
    });
  });

  describe('resolveTargetOrganizationId', () => {
    it('allows super administrator to omit organization filter or pick any organization', () => {
      const inputSuperActor = { userId: 1, isSuperAdmin: true, organizationId: 1 };
      expect(service.resolveTargetOrganizationId(inputSuperActor, undefined)).toBeNull();
      expect(service.resolveTargetOrganizationId(inputSuperActor, 42)).toBe(42);
    });

    it('scopes organization administrator to session organization', () => {
      const inputAdminActor = { userId: 7, isSuperAdmin: false, organizationId: 2 };
      expect(service.resolveTargetOrganizationId(inputAdminActor, undefined)).toBe(2);
      expect(service.resolveTargetOrganizationId(inputAdminActor, 2)).toBe(2);
    });

    it('rejects organization administrator requesting another organization', () => {
      const inputAdminActor = { userId: 7, isSuperAdmin: false, organizationId: 2 };
      expect(() => service.resolveTargetOrganizationId(inputAdminActor, 99)).toThrow(ForbiddenException);
    });
  });

  describe('assertCanManageOrganization', () => {
    it('allows super administrator for any organization', () => {
      const inputSuperActor = { userId: 1, isSuperAdmin: true, organizationId: 1 };
      expect(() => service.assertCanManageOrganization(inputSuperActor, 55)).not.toThrow();
    });

    it('rejects organization administrator for another organization', () => {
      const inputAdminActor = { userId: 7, isSuperAdmin: false, organizationId: 2 };
      expect(() => service.assertCanManageOrganization(inputAdminActor, 3)).toThrow(ForbiddenException);
    });
  });
});
