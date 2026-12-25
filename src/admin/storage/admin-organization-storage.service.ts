import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { In, Repository } from 'typeorm';

import { AdminAccessService } from '../admin-access.service';
import { AUTH_SCHEMA, EDUCATION_SCHEMA } from '../../constants/database-schema-constants';
import { DRIVE_MAX_FILE_BYTES } from '../../constants/drive-service-constants';
import {
  ESTIMATED_BANNER_AVERAGE_BYTES,
  ORGANIZATION_STORAGE_ENTRY_REFERENCE_FILE_CAP,
  resolveOrganizationStorageQuotaBytes,
  resolveServerStoragePoolBytes,
  STORAGE_FILE_IN_USE_CODE,
} from '../../constants/organization-storage-constants';
import {
  ORGANIZATION_LOG_CATEGORY_ORGANIZATION,
  ORGANIZATION_LOG_FILE_KIND_FILE,
  ORGANIZATION_LOG_FILE_KIND_IMAGE,
  ORGANIZATION_LOG_KIND_FILE_REMOVED,
} from '../../constants/organization-log-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
} from '../../constants/role-name-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { OrganizationEntity } from '../../database/entities/organization.entity';
import { OrganizationLogEntity } from '../../database/entities/organization-log.entity';
import { PostEntity } from '../../database/entities/post.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { DriveService } from '../../drive/drive-service';
import {
  OrganizationStorageFile,
  OrganizationStorageUsageService,
} from '../../drive/organization-storage-usage.service';
import { OrganizationLogService } from '../../organization-log/organization-log.service';
import {
  DeleteOrganizationStorageFileResponseDto,
  OrganizationDashboardDetailDto,
  OrganizationStorageDetailDto,
  StorageFileItemDto,
} from './dto/admin-organization-storage.dto';

@Injectable()
export class AdminOrganizationStorageService {
  constructor(
    private readonly adminAccessService: AdminAccessService,
    private readonly storageUsage: OrganizationStorageUsageService,
    private readonly organizationLogService: OrganizationLogService,
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(OrganizationLogEntity)
    private readonly organizationLogRepository: Repository<OrganizationLogEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepository: Repository<PostEntity>,
  ) {}

  /**
   * Returns dashboard metrics and summary for an organization.
   * Accessible by super administrators or administrators of the target organization.
   */
  async getOrganizationDashboard(
    req: Request,
    organizationId: number,
  ): Promise<OrganizationDashboardDetailDto> {
    await this.adminAccessService.resolveAccountDeletionActor(req, organizationId);
    const org = await this.assertOrganizationActive(organizationId);

    // 1. Account roster counts
    const accounts = await this.accountRepository.find({
      where: { organizationId },
    });

    let students = 0;
    let lecturers = 0;
    let administrators = 0;
    const lecturerAccountIds: number[] = [];

    for (const acc of accounts) {
      if (acc.role === STUDENT_ROLE_NAME) {
        students++;
      } else if (acc.role === LECTURER_ROLE_NAME) {
        lecturers++;
        lecturerAccountIds.push(acc.id);
      } else if (acc.role === ADMINISTRATOR_ROLE_NAME) {
        administrators++;
      }
    }

    // 2. Groups belonging to lecturers of this organization
    let totalGroups = 0;
    let groupsWithBanner = 0;
    if (lecturerAccountIds.length > 0) {
      const groups = await this.groupRepository.find({
        where: { teacherAccountId: In(lecturerAccountIds) },
        select: ['id', 'imageRef'],
      });
      totalGroups = groups.length;
      groupsWithBanner = groups.filter(
        (g) => typeof g.imageRef === 'string' && g.imageRef.trim().length > 0,
      ).length;
    }

    // 3. Storage metrics
    const storageFiles = await this.storageUsage.scanOrganizationFiles(organizationId, {
      syncLegacyCopies: true,
    });
    const quotaBytes = Number(org.storageQuotaBytes) || resolveOrganizationStorageQuotaBytes();
    const serverTotalPoolBytes = resolveServerStoragePoolBytes();
    let usedBytes = 0;
    for (const f of storageFiles) {
      usedBytes += f.size;
    }
    usedBytes += await this.storageUsage.sumAttachmentBytes(organizationId);
    const availableBytes = Math.max(0, quotaBytes - usedBytes);
    const usagePercent = quotaBytes > 0
      ? Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10)
      : 0;
    const estimatedMaxBanners = Math.floor(quotaBytes / ESTIMATED_BANNER_AVERAGE_BYTES);

    // 4. Recent activity from organization log
    const recentLogs = await this.organizationLogRepository.find({
      where: { organizationId },
      order: { occurredAt: 'DESC', id: 'DESC' },
      take: 5,
    });

    const recentActivity = recentLogs.map((log) => ({
      id: log.id,
      occurredAt: log.occurredAt.toISOString(),
      category: log.category,
      kind: log.kind,
      actorName: log.actorName,
      subjectName: log.subjectName || undefined,
      groupName: log.groupName || undefined,
      fileName: log.fileName || undefined,
      fileSizeBytes: log.fileSizeBytes ?? undefined,
    }));

    return {
      organization: {
        id: org.id,
        name: org.name,
        domain: org.domain,
        loginMethod: org.loginMethod,
        contactEmail: org.contactEmail,
        contactPhone: org.contactPhone,
        representative: {
          fullName: org.representativeFullName,
          email: org.representativeEmail,
          phone: org.representativePhone,
        },
        address: {
          town: org.addressTown,
          street: org.addressStreet,
          building: org.addressBuilding,
          postalCode: org.addressPostalCode,
          country: org.addressCountry,
        },
        isActive: org.isActive,
        createdAt: org.createdAt.toISOString(),
      },
      summary: {
        accounts: {
          total: accounts.length,
          students,
          lecturers,
          administrators,
        },
        groups: {
          total: totalGroups,
          withBanner: groupsWithBanner,
        },
        storage: {
          folderPath: `storage/drive/${organizationId}`,
          quotaBytes,
          usedBytes,
          availableBytes,
          usagePercent,
          fileCount: storageFiles.length,
          bannersCount: groupsWithBanner,
          serverTotalPoolBytes,
          maxFileSizeBytes: DRIVE_MAX_FILE_BYTES,
          estimatedMaxBanners,
        },
        recentActivity,
      },
    };
  }

  /**
   * Returns storage quota, folder path, and file list for an organization.
   * Accessible by super administrators or administrators of the target organization.
   */
  async getOrganizationStorage(
    req: Request,
    organizationId: number,
  ): Promise<OrganizationStorageDetailDto> {
    await this.adminAccessService.resolveAccountDeletionActor(req, organizationId);
    const org = await this.assertOrganizationActive(organizationId);

    const rawFiles = await this.storageUsage.scanOrganizationFiles(organizationId, {
      syncLegacyCopies: true,
    });
    const quotaBytes = Number(org.storageQuotaBytes) || resolveOrganizationStorageQuotaBytes();
    const serverTotalPoolBytes = resolveServerStoragePoolBytes();

    // Map files to groups and teacher accounts
    const filesWithContext = await this.enrichFilesWithGroupContext(
      organizationId,
      rawFiles,
    );

    let usedBytes = 0;
    for (const f of rawFiles) {
      usedBytes += f.size;
    }
    usedBytes += await this.storageUsage.sumAttachmentBytes(organizationId);
    const availableBytes = Math.max(0, quotaBytes - usedBytes);
    const usagePercent = quotaBytes > 0
      ? Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10)
      : 0;
    const estimatedMaxBanners = Math.floor(quotaBytes / ESTIMATED_BANNER_AVERAGE_BYTES);

    return {
      organizationId: org.id,
      organizationName: org.name,
      folderPath: `storage/drive/${organizationId}`,
      quotaBytes,
      usedBytes,
      availableBytes,
      usagePercent,
      fileCount: rawFiles.length,
      serverTotalPoolBytes,
      maxFileSizeBytes: DRIVE_MAX_FILE_BYTES,
      estimatedMaxBanners,
      files: filesWithContext,
    };
  }

  /**
   * Deletes one stored file for an organization administrator.
   * Missing files are a successful no-op. A group banner requires `force`.
   */
  async deleteOrganizationFile(
    req: Request,
    organizationId: number,
    ref: string,
    force: boolean,
  ): Promise<DeleteOrganizationStorageFileResponseDto> {
    const actor = await this.adminAccessService.resolveAccountDeletionActor(req, organizationId);
    if (!DriveService.isValidDriveRef(ref)) {
      throw new BadRequestException('Invalid driveRef format — expected UUID v4');
    }
    await this.assertOrganizationActive(organizationId);
    return this.storageUsage.withOrganizationLock(organizationId, async () => {
      const plan = await this.storageUsage.planRemoval(organizationId, ref);
      if (plan.disposition === 'foreign') {
        throw new NotFoundException('Drive object not found');
      }
      if (plan.disposition === 'owned' && plan.bannerGroups.length > 0 && !force) {
        throw new HttpException(
          { code: STORAGE_FILE_IN_USE_CODE, groups: plan.bannerGroups },
          HttpStatus.CONFLICT,
        );
      }
      let releasedBytes = 0;
      if (plan.disposition === 'owned') {
        await this.storageUsage.commitRemoval(organizationId, ref, plan);
        releasedBytes = plan.releasedBytes;
        await this.organizationLogService.record({
          organizationId,
          category: ORGANIZATION_LOG_CATEGORY_ORGANIZATION,
          kind: ORGANIZATION_LOG_KIND_FILE_REMOVED,
          actorUserId: actor.userId,
          fileKind: plan.mimeType.startsWith('image/')
            ? ORGANIZATION_LOG_FILE_KIND_IMAGE
            : ORGANIZATION_LOG_FILE_KIND_FILE,
          fileName: ref,
          fileSizeBytes: releasedBytes,
        });
      }
      const usage = await this.storageUsage.getUsage(organizationId, { syncLegacyCopies: false });
      return { ref, releasedBytes, usage };
    });
  }

  private async enrichFilesWithGroupContext(
    organizationId: number,
    files: OrganizationStorageFile[],
  ): Promise<StorageFileItemDto[]> {
    if (files.length === 0) {
      return [];
    }

    // 1. Find all teacher accounts in this organization
    const teacherAccounts = await this.accountRepository.find({
      where: { organizationId, role: LECTURER_ROLE_NAME },
    });
    const teacherAccountIds = teacherAccounts.map((a) => a.id);

    // 2. Map teacher accounts to user names and emails
    const teacherUserIds = [...new Set(teacherAccounts.map((a) => a.userId))];
    const users = teacherUserIds.length > 0
      ? await this.userRepository.find({ where: { id: In(teacherUserIds) } })
      : [];
    const usersById = new Map(users.map((u) => [u.id, u]));
    const teacherInfoByAccountId = new Map<number, { name: string; email: string }>();
    for (const acc of teacherAccounts) {
      const user = usersById.get(acc.userId);
      if (user) {
        const fullName = `${user.name} ${user.surname}`.trim();
        teacherInfoByAccountId.set(acc.id, {
          name: fullName || user.nickname || user.email,
          email: user.email,
        });
      }
    }

    // 3. Find groups with banners in this organization
    const fileRefs = files.map((f) => f.ref);
    const groups = teacherAccountIds.length > 0
      ? await this.groupRepository.find({
          where: {
            teacherAccountId: In(teacherAccountIds),
            imageRef: In(fileRefs),
          },
        })
      : [];

    const groupByImageRef = new Map<string, GroupEntity>();
    for (const g of groups) {
      if (g.imageRef) {
        groupByImageRef.set(g.imageRef.trim(), g);
      }
    }

    const entryCounts = await this.countEntryReferences(
      organizationId,
      files.slice(0, ORGANIZATION_STORAGE_ENTRY_REFERENCE_FILE_CAP).map((file) => file.ref),
    );

    return files.map((file, index) => {
      const group = groupByImageRef.get(file.ref);
      let lecturerName: string | null = null;
      let lecturerEmail: string | null = null;
      if (group) {
        const teacher = teacherInfoByAccountId.get(group.teacherAccountId);
        if (teacher) {
          lecturerName = teacher.name;
          lecturerEmail = teacher.email;
        }
      }

      const item: StorageFileItemDto = {
        ref: file.ref,
        fileName: file.ref,
        size: file.size,
        mimeType: file.mimeType,
        createdAt: file.createdAt.toISOString(),
        groupId: group?.id ?? null,
        groupName: group?.name ?? null,
        subjectName: group?.subjectName ?? null,
        lecturerName,
        lecturerEmail,
        downloadUrl: `/api/drive/${file.ref}?organizationId=${organizationId}`,
        usedAsBanner: group !== undefined,
      };
      if (index < ORGANIZATION_STORAGE_ENTRY_REFERENCE_FILE_CAP) {
        item.usedInEntries = entryCounts.get(file.ref) ?? 0;
      }
      return item;
    });
  }

  private async countEntryReferences(
    organizationId: number,
    refs: string[],
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (refs.length === 0) {
      return counts;
    }
    const rows: Array<{ ref: string; count: number | string }> = await this.postRepository.query(
      `
      SELECT needle.ref AS ref, COUNT(post.id)::int AS count
      FROM unnest($1::text[]) AS needle(ref)
      INNER JOIN ${EDUCATION_SCHEMA}.posts post
        ON post.content IS NOT NULL
       AND position(('drive:' || needle.ref) IN post.content) > 0
      INNER JOIN ${EDUCATION_SCHEMA}.groups grp
        ON grp.id = post.group_id
      INNER JOIN ${AUTH_SCHEMA}.accounts account
        ON account.id = grp.teacher_account_id
      WHERE account.organization_id = $2
        AND account.role = $3
      GROUP BY needle.ref
      `,
      [refs, organizationId, LECTURER_ROLE_NAME],
    );
    for (const row of rows) {
      const count = Number(row.count);
      if (Number.isFinite(count)) {
        counts.set(row.ref, count);
      }
    }
    return counts;
  }

  private async assertOrganizationActive(organizationId: number): Promise<OrganizationEntity> {
    const org = await this.organizationRepository.findOne({
      where: { id: organizationId },
    });
    if (!org) {
      throw new NotFoundException(`Organization ${organizationId} not found`);
    }
    if (!org.isActive) {
      throw new BadRequestException(`Organization ${organizationId} is inactive`);
    }
    return org;
  }
}
