import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../../constants/role-name-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { UserRolesService } from '../../user-roles/user-roles-service';
import type { SessionSubject } from '../session/session.service';

/**
 * Central access decisions from `subject.activeRole` and `subject.organizationId`.
 * When a user holds several roles, the selected `activeRole` decides.
 * If `activeRole` is null (old sessions), fall back to held roles but never grant
 * administrator rights across organizations.
 */
@Injectable()
export class GroupAccessPolicy {
  constructor(
    private readonly userRolesService: UserRolesService,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
  ) {}

  isSuper(subject: SessionSubject): boolean {
    return subject.activeRole === SUPER_ROLE_NAME;
  }

  isOrgAdmin(subject: SessionSubject, organizationId: number): boolean {
    return (
      subject.activeRole === ADMINISTRATOR_ROLE_NAME &&
      subject.organizationId === organizationId
    );
  }

  async lecturerAccountId(subject: SessionSubject): Promise<number | null> {
    if (!this.roleAllowsLecturerLookup(subject)) {
      return null;
    }
    return this.findAccountInSessionOrg(subject, LECTURER_ROLE_NAME);
  }

  async studentAccountId(subject: SessionSubject): Promise<number | null> {
    if (!this.roleAllowsStudentLookup(subject)) {
      return null;
    }
    return this.findAccountInSessionOrg(subject, STUDENT_ROLE_NAME);
  }

  async groupOrganizationId(groupId: number): Promise<number | null> {
    const group = await this.groupRepository.findOne({
      where: { id: groupId },
      select: ['id', 'teacherAccountId'],
    });
    if (!group) {
      return null;
    }
    const teacherAccount = await this.accountRepository.findOne({
      where: { id: group.teacherAccountId },
      select: ['id', 'organizationId'],
    });
    return teacherAccount?.organizationId ?? null;
  }

  /**
   * Super, org admin of the group's organization, or the lecturer who owns the group.
   * @returns lecturer account id when acting as lecturer, otherwise the group's teacher account id.
   */
  async assertCanManageGroup(subject: SessionSubject, groupId: number): Promise<number> {
    const group = await this.requireGroup(groupId);
    if (!(await this.canManageLoadedGroup(subject, group))) {
      throw new ForbiddenException('Not authorized to manage this group');
    }
    const lecturerId = await this.lecturerAccountId(subject);
    return lecturerId ?? group.teacherAccountId;
  }

  async assertCanReadGroup(subject: SessionSubject, groupId: number): Promise<void> {
    const group = await this.requireGroup(groupId);
    if (await this.canManageLoadedGroup(subject, group)) {
      return;
    }
    if (await this.isEnrolledStudentOfGroup(subject, group.id)) {
      return;
    }
    throw new ForbiddenException('Not authorized');
  }

  async canManageGroup(subject: SessionSubject, groupId: number): Promise<boolean> {
    const group = await this.groupRepository.findOne({
      where: { id: groupId },
      select: ['id', 'teacherAccountId'],
    });
    if (!group) {
      return false;
    }
    return this.canManageLoadedGroup(subject, group);
  }

  async canReadGroup(subject: SessionSubject, groupId: number): Promise<boolean> {
    if (await this.canManageGroup(subject, groupId)) {
      return true;
    }
    return this.isEnrolledStudentOfGroup(subject, groupId);
  }

  /**
   * Staff view in the session organization: active super, or admin of that org.
   * Used by catalog / preview so `activeRole: 'student'` never gets `isOwner`.
   */
  async isStaffInSessionOrg(subject: SessionSubject): Promise<boolean> {
    if (this.isSuper(subject)) {
      return true;
    }
    if (subject.organizationId != null && this.isOrgAdmin(subject, subject.organizationId)) {
      return true;
    }
    if (subject.activeRole !== null) {
      return false;
    }
    if (await this.userRolesService.userHasRole(subject.userId, SUPER_ROLE_NAME)) {
      return true;
    }
    if (subject.organizationId == null) {
      return false;
    }
    return this.userRolesService.userHasRoleInOrganization(
      subject.userId,
      subject.organizationId,
      ADMINISTRATOR_ROLE_NAME,
    );
  }

  private roleAllowsLecturerLookup(subject: SessionSubject): boolean {
    return subject.activeRole === LECTURER_ROLE_NAME || subject.activeRole === null;
  }

  private roleAllowsStudentLookup(subject: SessionSubject): boolean {
    return subject.activeRole === STUDENT_ROLE_NAME || subject.activeRole === null;
  }

  private async findAccountInSessionOrg(
    subject: SessionSubject,
    roleName: string,
  ): Promise<number | null> {
    if (subject.organizationId != null) {
      return this.userRolesService.findAccountIdForRoleInOrganization(
        subject.userId,
        subject.organizationId,
        roleName,
      );
    }
    if (subject.activeRole !== null) {
      return null;
    }
    return this.userRolesService.findAccountIdForRole(subject.userId, roleName);
  }

  private async requireGroup(groupId: number): Promise<GroupEntity> {
    const group = await this.groupRepository.findOne({
      where: { id: groupId },
      select: ['id', 'teacherAccountId'],
    });
    if (!group) {
      throw new ForbiddenException('Group not found');
    }
    return group;
  }

  private async canManageLoadedGroup(
    subject: SessionSubject,
    group: Pick<GroupEntity, 'id' | 'teacherAccountId'>,
  ): Promise<boolean> {
    if (this.isSuper(subject)) {
      return true;
    }
    if (
      subject.activeRole === null &&
      (await this.userRolesService.userHasRole(subject.userId, SUPER_ROLE_NAME))
    ) {
      return true;
    }
    const groupOrgId = await this.groupOrganizationId(group.id);
    if (groupOrgId == null) {
      return false;
    }
    if (this.isOrgAdmin(subject, groupOrgId)) {
      return true;
    }
    if (
      subject.activeRole === null &&
      subject.organizationId === groupOrgId &&
      (await this.userRolesService.userHasRoleInOrganization(
        subject.userId,
        groupOrgId,
        ADMINISTRATOR_ROLE_NAME,
      ))
    ) {
      return true;
    }
    const lecturerId = await this.lecturerAccountId(subject);
    return lecturerId !== null && group.teacherAccountId === lecturerId;
  }

  private async isEnrolledStudentOfGroup(
    subject: SessionSubject,
    groupId: number,
  ): Promise<boolean> {
    const studentId = await this.studentAccountId(subject);
    if (studentId === null) {
      return false;
    }
    return this.enrollmentRepository.exist({
      where: { groupId, studentAccountId: studentId },
    });
  }
}
