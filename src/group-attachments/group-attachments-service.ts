import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { ReadStream } from 'node:fs';

import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import {
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_MARKDOWN_PATH_PREFIX,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
  GROUP_ATTACHMENT_MISSING_FILE_MESSAGE,
  GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE,
  GROUP_ATTACHMENT_UNSUPPORTED_TYPE_MESSAGE,
} from '../constants/group-attachment-constants';
import {
  ORGANIZATION_LOG_FILE_KIND_FILE,
  ORGANIZATION_LOG_KIND_FILE_REMOVED,
  ORGANIZATION_LOG_KIND_FILE_STORED,
} from '../constants/organization-log-constants';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';
import { OrganizationStorageUsageService } from '../drive/organization-storage-usage.service';
import { OrganizationLogService } from '../organization-log/organization-log.service';
import {
  buildAttachmentMarkdown,
  detectGroupAttachment,
  sanitizeOriginalFilename,
} from './group-attachment-file-validation';
import { resolveGroupAttachmentPath } from './group-attachment-path';
import {
  assertAttachmentFileSize,
  assertGroupAttachmentQuota,
  assertOrganizationAttachmentQuota,
} from './group-attachment-quota';
import type {
  GroupAttachmentDeleteDto,
  GroupAttachmentDto,
  GroupAttachmentListDto,
} from './dto/group-attachment.dto';

export type GroupAttachmentDownload = {
  stream: ReadStream;
  mimeType: string;
  sizeBytes: number;
  originalFilename: string;
};

export type GroupAttachmentRemoval = {
  releasedBytes: number;
  usedBytes: number;
  originalFilename: string | null;
};

/**
 * Group Markdown attachments: upload, list, download, and delete.
 * Shared by the group API and the admin group-storage API.
 */
@Injectable()
export class GroupAttachmentsService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly groupAccessPolicy: GroupAccessPolicy,
    private readonly storageUsage: OrganizationStorageUsageService,
    private readonly organizationLogService: OrganizationLogService,
    @InjectRepository(GroupAttachmentEntity)
    private readonly attachmentRepository: Repository<GroupAttachmentEntity>,
  ) {}

  async requireSubject(req: Request): Promise<SessionSubject> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (subject === null) {
      throw new ForbiddenException('Not authorized');
    }
    return subject;
  }

  async upload(
    req: Request,
    groupId: number,
    file: Express.Multer.File | undefined,
  ): Promise<GroupAttachmentDto> {
    const subject = await this.requireSubject(req);
    await this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
    const organizationId = await this.requireGroupOrganizationId(groupId);
    if (!file || !file.buffer) {
      throw new BadRequestException(GROUP_ATTACHMENT_MISSING_FILE_MESSAGE);
    }
    const bytes = file.buffer;
    assertAttachmentFileSize(bytes.length);
    const originalFilename = sanitizeOriginalFilename(file.originalname ?? '');
    const detected = detectGroupAttachment(originalFilename, bytes);
    if (!detected.ok) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          code: GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE,
          message: GROUP_ATTACHMENT_UNSUPPORTED_TYPE_MESSAGE,
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.storageUsage.withOrganizationLock(organizationId, async () => {
      const usedBytes = await this.sumGroupBytes(groupId);
      assertGroupAttachmentQuota(usedBytes, GROUP_ATTACHMENT_GROUP_QUOTA_BYTES, bytes.length);
      const usage = await this.storageUsage.getUsage(organizationId, { syncLegacyCopies: false });
      assertOrganizationAttachmentQuota(usage, bytes.length);

      const id = randomUUID();
      const storedKey = randomUUID();
      const absolutePath = resolveGroupAttachmentPath(organizationId, groupId, storedKey);
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, bytes);
      const createdAt = new Date();
      try {
        await this.attachmentRepository.save({
          id,
          groupId,
          organizationId,
          uploaderUserId: subject.userId,
          originalFilename,
          storedKey,
          mimeType: detected.mimeType,
          extension: detected.extension,
          sizeBytes: bytes.length,
          createdAt,
        });
      } catch (error) {
        await unlink(absolutePath).catch(() => undefined);
        throw error;
      }
      this.storageUsage.invalidate(organizationId);
      await this.organizationLogService.recordForGroup({
        groupId,
        kind: ORGANIZATION_LOG_KIND_FILE_STORED,
        actorAccountId: null,
        detail: {
          fileKind: ORGANIZATION_LOG_FILE_KIND_FILE,
          fileName: originalFilename,
          fileSizeBytes: bytes.length,
        },
      });
      return this.toDto({
        id,
        groupId,
        originalFilename,
        mimeType: detected.mimeType,
        sizeBytes: bytes.length,
        createdAt,
        uploaderUserId: subject.userId,
      });
    });
  }

  async list(req: Request, groupId: number): Promise<GroupAttachmentListDto> {
    const subject = await this.requireSubject(req);
    await this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
    const rows = await this.attachmentRepository.find({
      where: { groupId },
      order: { createdAt: 'DESC' },
    });
    const usedBytes = rows.reduce((sum, row) => sum + Number(row.sizeBytes), 0);
    return {
      items: rows.map((row) => this.toDto(row)),
      usedBytes,
      quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
      fileCount: rows.length,
      maxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
    };
  }

  async openForDownload(
    req: Request,
    attachmentId: string,
  ): Promise<GroupAttachmentDownload> {
    const subject = await this.requireSubject(req);
    const row = await this.requireAttachment(attachmentId);
    await this.groupAccessPolicy.assertCanReadGroup(subject, row.groupId);
    const absolutePath = resolveGroupAttachmentPath(row.organizationId, row.groupId, row.storedKey);
    if (!existsSync(absolutePath)) {
      throw new NotFoundException('Attachment not found');
    }
    return {
      stream: createReadStream(absolutePath),
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes),
      originalFilename: row.originalFilename,
    };
  }

  async deleteForManager(
    req: Request,
    attachmentId: string,
  ): Promise<GroupAttachmentDeleteDto> {
    const subject = await this.requireSubject(req);
    const row = await this.requireAttachment(attachmentId);
    await this.groupAccessPolicy.assertCanManageGroup(subject, row.groupId);
    const removal = await this.removeAttachment(row.organizationId, row.groupId, attachmentId);
    if (removal.originalFilename === null) {
      throw new NotFoundException('Attachment not found');
    }
    await this.logRemoval(row.groupId, removal);
    return { releasedBytes: removal.releasedBytes, usedBytes: removal.usedBytes };
  }

  async removeAttachment(
    organizationId: number,
    groupId: number,
    attachmentId: string,
  ): Promise<GroupAttachmentRemoval> {
    return this.storageUsage.withOrganizationLock(organizationId, async () => {
      const row = await this.attachmentRepository.findOne({
        where: { id: attachmentId, groupId, organizationId },
      });
      if (row === null) {
        return { releasedBytes: 0, usedBytes: await this.sumGroupBytes(groupId), originalFilename: null };
      }
      await this.attachmentRepository.delete({ id: row.id });
      const absolutePath = resolveGroupAttachmentPath(row.organizationId, row.groupId, row.storedKey);
      try {
        await unlink(absolutePath);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT') {
          throw error;
        }
      }
      this.storageUsage.invalidate(organizationId);
      return {
        releasedBytes: Number(row.sizeBytes),
        usedBytes: await this.sumGroupBytes(groupId),
        originalFilename: row.originalFilename,
      };
    });
  }

  async removeAllForGroup(organizationId: number, groupId: number): Promise<{
    deletedCount: number;
    releasedBytes: number;
    files: Array<{ originalFilename: string; sizeBytes: number }>;
  }> {
    return this.storageUsage.withOrganizationLock(organizationId, async () => {
      const rows = await this.attachmentRepository.find({
        where: { groupId, organizationId },
      });
      let releasedBytes = 0;
      const files: Array<{ originalFilename: string; sizeBytes: number }> = [];
      for (const row of rows) {
        await this.attachmentRepository.delete({ id: row.id });
        const absolutePath = resolveGroupAttachmentPath(row.organizationId, row.groupId, row.storedKey);
        try {
          await unlink(absolutePath);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code !== 'ENOENT') {
            throw error;
          }
        }
        releasedBytes += Number(row.sizeBytes);
        files.push({ originalFilename: row.originalFilename, sizeBytes: Number(row.sizeBytes) });
      }
      this.storageUsage.invalidate(organizationId);
      return { deletedCount: rows.length, releasedBytes, files };
    });
  }

  async listRowsForGroup(groupId: number): Promise<GroupAttachmentEntity[]> {
    return this.attachmentRepository.find({
      where: { groupId },
      order: { createdAt: 'DESC' },
    });
  }

  async sumGroupBytes(groupId: number): Promise<number> {
    const raw = await this.attachmentRepository
      .createQueryBuilder('attachment')
      .select('COALESCE(SUM(attachment.size_bytes), 0)', 'total')
      .where('attachment.group_id = :groupId', { groupId })
      .getRawOne<{ total: string | number }>();
    return Number(raw?.total) || 0;
  }

  toDto(row: {
    id: string;
    groupId: number;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
    uploaderUserId: number | null;
  }): GroupAttachmentDto {
    const publicGroupId = row.groupId + GROUP_RESPONSE_GROUP_ID_OFFSET;
    const url = `${GROUP_ATTACHMENT_MARKDOWN_PATH_PREFIX}${row.id}`;
    return {
      id: row.id,
      groupId: publicGroupId,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes),
      createdAt: row.createdAt.toISOString(),
      uploaderUserId: row.uploaderUserId,
      url,
      markdown: buildAttachmentMarkdown({
        originalFilename: row.originalFilename,
        mimeType: row.mimeType,
        url,
      }),
    };
  }

  async logRemoval(
    groupId: number,
    removal: GroupAttachmentRemoval,
  ): Promise<void> {
    if (removal.originalFilename === null) {
      return;
    }
    await this.organizationLogService.recordForGroup({
      groupId,
      kind: ORGANIZATION_LOG_KIND_FILE_REMOVED,
      actorAccountId: null,
      detail: {
        fileKind: ORGANIZATION_LOG_FILE_KIND_FILE,
        fileName: removal.originalFilename,
        fileSizeBytes: removal.releasedBytes,
      },
    });
  }

  private async requireGroupOrganizationId(groupId: number): Promise<number> {
    const organizationId = await this.groupAccessPolicy.groupOrganizationId(groupId);
    if (organizationId === null) {
      throw new ForbiddenException('Group not found');
    }
    return organizationId;
  }

  private async requireAttachment(attachmentId: string): Promise<GroupAttachmentEntity> {
    const row = await this.attachmentRepository.findOne({
      where: { id: attachmentId },
    });
    if (row === null) {
      throw new NotFoundException('Attachment not found');
    }
    return row;
  }
}
