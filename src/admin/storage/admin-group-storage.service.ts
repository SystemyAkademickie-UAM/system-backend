import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { In, Repository } from 'typeorm';

import { GroupAccessPolicy } from '../../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../../auth/session/session.service';
import { LECTURER_ROLE_NAME } from '../../constants/role-name-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { OrganizationEntity } from '../../database/entities/organization.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { GroupStorageUsageService } from '../../drive/group-storage-usage.service';
import { OrganizationStorageUsageService } from '../../drive/organization-storage-usage.service';
import { GroupAttachmentsService } from '../../group-attachments/group-attachments-service';
import type {
  AdminGroupStorageCleanDto,
  AdminGroupStorageDeleteFileDto,
  AdminGroupStorageDetailDto,
  AdminOrganizationGroupStorageDto,
} from './dto/admin-group-storage.dto';

/**
 * Organization administrator view of per-group Markdown attachment storage.
 * Access follows `activeRole` through GroupAccessPolicy.
 */
@Injectable()
export class AdminGroupStorageService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly groupAccessPolicy: GroupAccessPolicy,
    private readonly storageUsage: OrganizationStorageUsageService,
    private readonly attachmentsService: GroupAttachmentsService,
    private readonly groupStorageUsage: GroupStorageUsageService,
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
  ) {}

  async listOrganizationGroups(
    req: Request,
    organizationId: number,
  ): Promise<AdminOrganizationGroupStorageDto> {
    await this.assertAdminAccess(req, organizationId);
    await this.requireOrganization(organizationId);
    const usage = await this.storageUsage.getUsage(organizationId, { syncLegacyCopies: false });
    const groups = await this.listOrganizationGroupRows(organizationId);
    const summaries = [];
    for (const group of groups) {
      const rows = await this.attachmentsService.listRowsForGroup(group.id);
      const usage = await this.groupStorageUsage.getUsage(group.id);
      summaries.push({
        groupId: group.id,
        name: group.name,
        lecturerName: group.lecturerName,
        attachmentBytes: usage.usedBytes,
        attachmentCount: rows.length,
        groupQuotaBytes: usage.quotaBytes,
      });
    }
    return {
      organization: { quotaBytes: usage.quotaBytes, usedBytes: usage.usedBytes },
      groups: summaries,
    };
  }

  async getGroupStorage(
    req: Request,
    organizationId: number,
    groupId: number,
  ): Promise<AdminGroupStorageDetailDto> {
    await this.assertAdminAccess(req, organizationId);
    const group = await this.requireGroupInOrganization(organizationId, groupId);
    const rows = await this.attachmentsService.listRowsForGroup(groupId);
    const usage = await this.groupStorageUsage.getUsage(groupId);
    const uploaderIds = [...new Set(rows.map((row) => row.uploaderUserId).filter((id): id is number => id !== null))];
    const uploaders = uploaderIds.length > 0
      ? await this.userRepository.find({ where: { id: In(uploaderIds) } })
      : [];
    const uploaderNameById = new Map(uploaders.map((user) => [user.id, formatUserName(user)]));
    return {
      groupId: group.id,
      name: group.name,
      lecturerName: group.lecturerName,
      attachmentBytes: usage.usedBytes,
      attachmentCount: rows.length,
      groupQuotaBytes: usage.quotaBytes,
      files: rows.map((row) => ({
        id: row.id,
        originalFilename: row.originalFilename,
        mimeType: row.mimeType,
        sizeBytes: Number(row.sizeBytes),
        createdAt: row.createdAt.toISOString(),
        uploaderUserId: row.uploaderUserId,
        uploaderName: row.uploaderUserId === null
          ? ''
          : (uploaderNameById.get(row.uploaderUserId) ?? ''),
      })),
    };
  }

  async deleteGroupFile(
    req: Request,
    organizationId: number,
    groupId: number,
    attachmentId: string,
  ): Promise<AdminGroupStorageDeleteFileDto> {
    await this.assertAdminAccess(req, organizationId);
    await this.requireGroupInOrganization(organizationId, groupId);
    const removal = await this.attachmentsService.removeAttachment(organizationId, groupId, attachmentId);
    await this.attachmentsService.logRemoval(groupId, removal);
    return { releasedBytes: removal.releasedBytes, usedBytes: removal.usedBytes };
  }

  async cleanGroupStorage(
    req: Request,
    organizationId: number,
    groupId: number,
  ): Promise<AdminGroupStorageCleanDto> {
    await this.assertAdminAccess(req, organizationId);
    await this.requireGroupInOrganization(organizationId, groupId);
    const cleaned = await this.attachmentsService.removeAllForGroup(organizationId, groupId);
    for (const file of cleaned.files) {
      await this.attachmentsService.logRemoval(groupId, {
        releasedBytes: file.sizeBytes,
        usedBytes: 0,
        originalFilename: file.originalFilename,
      });
    }
    return { deletedCount: cleaned.deletedCount, releasedBytes: cleaned.releasedBytes };
  }

  private async assertAdminAccess(req: Request, organizationId: number): Promise<SessionSubject> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (subject === null) {
      throw new ForbiddenException('Not authorized');
    }
    if (this.groupAccessPolicy.isSuper(subject)) {
      return subject;
    }
    if (this.groupAccessPolicy.isOrgAdmin(subject, organizationId)) {
      return subject;
    }
    throw new ForbiddenException('Not authorized');
  }

  private async requireOrganization(organizationId: number): Promise<void> {
    const organization = await this.organizationRepository.findOne({ where: { id: organizationId } });
    if (organization === null) {
      throw new NotFoundException('Organization not found');
    }
  }

  private async requireGroupInOrganization(
    organizationId: number,
    groupId: number,
  ): Promise<{ id: number; name: string; lecturerName: string }> {
    const groupOrgId = await this.groupAccessPolicy.groupOrganizationId(groupId);
    if (groupOrgId !== organizationId) {
      throw new NotFoundException('Group not found');
    }
    const group = await this.groupRepository.findOne({
      where: { id: groupId },
      select: ['id', 'name', 'teacherAccountId'],
    });
    if (group === null) {
      throw new NotFoundException('Group not found');
    }
    return {
      id: group.id,
      name: group.name,
      lecturerName: await this.lecturerNameForAccount(group.teacherAccountId),
    };
  }

  private async listOrganizationGroupRows(
    organizationId: number,
  ): Promise<Array<{ id: number; name: string; lecturerName: string }>> {
    const teachers = await this.accountRepository.find({
      where: { organizationId, role: LECTURER_ROLE_NAME },
    });
    if (teachers.length === 0) {
      return [];
    }
    const groups = await this.groupRepository.find({
      where: { teacherAccountId: In(teachers.map((teacher) => teacher.id)) },
      order: { id: 'ASC' },
    });
    const lecturerNameByAccountId = await this.lecturerNames(
      teachers.map((teacher) => teacher.userId),
      teachers,
    );
    return groups.map((group) => ({
      id: group.id,
      name: group.name,
      lecturerName: lecturerNameByAccountId.get(group.teacherAccountId) ?? '',
    }));
  }

  private async lecturerNameForAccount(teacherAccountId: number): Promise<string> {
    const account = await this.accountRepository.findOne({ where: { id: teacherAccountId } });
    if (account === null) {
      return '';
    }
    const user = await this.userRepository.findOne({ where: { id: account.userId } });
    return user === null ? '' : formatUserName(user);
  }

  private async lecturerNames(
    userIds: number[],
    teachers: AccountEntity[],
  ): Promise<Map<number, string>> {
    const users = userIds.length > 0
      ? await this.userRepository.find({ where: { id: In(userIds) } })
      : [];
    const nameByUserId = new Map(users.map((user) => [user.id, formatUserName(user)]));
    const nameByAccountId = new Map<number, string>();
    for (const teacher of teachers) {
      nameByAccountId.set(teacher.id, nameByUserId.get(teacher.userId) ?? '');
    }
    return nameByAccountId;
  }
}

function formatUserName(user: Pick<UserEntity, 'name' | 'surname'>): string {
  return `${user.name} ${user.surname}`.trim();
}
