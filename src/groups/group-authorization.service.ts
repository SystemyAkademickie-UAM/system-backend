import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../auth/session/session.service';

/**
 * Lecturer-only group management: group owner, org admin of the group's organization, or super.
 * Decisions always go through {@link GroupAccessPolicy} so `activeRole` and org isolation apply.
 */
@Injectable()
export class GroupAuthorizationService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly groupAccessPolicy: GroupAccessPolicy,
  ) {}

  async assertLecturerOwnsGroup(subject: SessionSubject, groupId: number): Promise<number> {
    return this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
  }

  async assertLecturerOwnsGroupFromRequest(
    req: Request,
    groupId: number,
    queryAuth?: string,
  ): Promise<number> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req, queryAuth);
    if (!subject) {
      throw new ForbiddenException('Not authorized');
    }
    return this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
  }

  async isLecturerOwner(subject: SessionSubject, groupId: number): Promise<boolean> {
    return this.groupAccessPolicy.canManageGroup(subject, groupId);
  }
}
