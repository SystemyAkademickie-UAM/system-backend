import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

import { SessionService } from '../../auth/session/session.service';
import { ADMINISTRATOR_ROLE_NAME, SUPER_ROLE_NAME } from '../../constants/role-name-constants';
import { UserRolesService } from '../../user-roles/user-roles-service';
import type { AdminGroupTemplateActor } from './admin-group-template.types';

/**
 * Authorization gate for admin group template gallery management.
 * Super administrators may manage templates across all organizations;
 * organization administrators are strictly scoped to their session organization.
 */
@Injectable()
export class AdminGroupTemplatesAccessService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
  ) {}

  /**
   * Resolves the authenticated actor and verifies `super` or session-organization `administrator` role.
   * Throws `401 Unauthorized` when the session is missing and `403 Forbidden` when role checks fail.
   */
  async resolveActor(req: Request): Promise<AdminGroupTemplateActor> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (subject === null) {
      throw new UnauthorizedException('Unauthorized');
    }
    const isSuperAdmin = await this.userRolesService.userHasRole(subject.userId, SUPER_ROLE_NAME);
    if (isSuperAdmin) {
      return { userId: subject.userId, isSuperAdmin: true, organizationId: subject.organizationId };
    }
    if (subject.organizationId === null) {
      throw new ForbiddenException('Requires administrator or super role');
    }
    const isOrgAdmin = await this.userRolesService.userHasRoleInOrganization(
      subject.userId,
      subject.organizationId,
      ADMINISTRATOR_ROLE_NAME,
    );
    if (!isOrgAdmin) {
      throw new ForbiddenException('Requires administrator or super role');
    }
    return { userId: subject.userId, isSuperAdmin: false, organizationId: subject.organizationId };
  }

  /**
   * Resolves the effective organization filter for gallery listing.
   * Returns `null` when a super administrator inspects all organizations.
   */
  resolveTargetOrganizationId(
    actor: AdminGroupTemplateActor,
    requestedOrganizationId?: number,
  ): number | null {
    if (actor.isSuperAdmin) {
      return requestedOrganizationId ?? null;
    }
    if (requestedOrganizationId !== undefined && requestedOrganizationId !== actor.organizationId) {
      throw new ForbiddenException('Not authorized to access templates of another organization');
    }
    return actor.organizationId;
  }

  /**
   * Ensures the actor is allowed to view, edit, or delete a template owned by `templateOrganizationId`.
   */
  assertCanManageOrganization(actor: AdminGroupTemplateActor, templateOrganizationId: number): void {
    if (actor.isSuperAdmin) {
      return;
    }
    if (actor.organizationId !== templateOrganizationId) {
      throw new ForbiddenException('Not authorized to manage templates of another organization');
    }
  }
}
