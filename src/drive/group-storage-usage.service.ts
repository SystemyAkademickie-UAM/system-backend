import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
} from '../constants/group-attachment-constants';
import {
  STORAGE_USAGE_PERCENT_MAX,
  STORAGE_USAGE_PERCENT_TENTHS_DIVISOR,
  STORAGE_USAGE_PERCENT_TENTHS_SCALE,
} from '../constants/organization-storage-constants';
import { DriveEntity } from '../database/entities/drive.entity';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';

export type GroupStorageUsage = {
  usedBytes: number;
  quotaBytes: number;
  availableBytes: number;
  usagePercent: number;
  maxFileBytes: number;
};

/**
 * Shared group quota: attachments plus entry images attributed to the group.
 */
@Injectable()
export class GroupStorageUsageService {
  constructor(
    @InjectRepository(GroupAttachmentEntity)
    private readonly attachmentRepository: Repository<GroupAttachmentEntity>,
    @InjectRepository(DriveEntity)
    private readonly driveRepository: Repository<DriveEntity>,
  ) {}

  /**
   * Returns the unified group usage used by the editor and admin disk-space page.
   */
  async getUsage(groupId: number): Promise<GroupStorageUsage> {
    const usedBytes = await this.getUsedBytes(groupId);
    const quotaBytes = GROUP_ATTACHMENT_GROUP_QUOTA_BYTES;
    const availableBytes = Math.max(0, quotaBytes - usedBytes);
    const usagePercent = quotaBytes > 0
      ? Math.min(
        STORAGE_USAGE_PERCENT_MAX,
        Math.round((usedBytes / quotaBytes) * STORAGE_USAGE_PERCENT_TENTHS_SCALE)
          / STORAGE_USAGE_PERCENT_TENTHS_DIVISOR,
      )
      : 0;
    return {
      usedBytes,
      quotaBytes,
      availableBytes,
      usagePercent,
      maxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
    };
  }

  /**
   * Sum of attachment `size_bytes` and drive `size` for one internal group id.
   */
  async getUsedBytes(groupId: number): Promise<number> {
    const [attachmentBytes, driveBytes] = await Promise.all([
      this.sumAttachmentBytes(groupId),
      this.sumDriveBytes(groupId),
    ]);
    return attachmentBytes + driveBytes;
  }

  private async sumAttachmentBytes(groupId: number): Promise<number> {
    const raw = await this.attachmentRepository
      .createQueryBuilder('attachment')
      .select('COALESCE(SUM(attachment.size_bytes), 0)', 'total')
      .where('attachment.group_id = :groupId', { groupId })
      .getRawOne<{ total: string | number }>();
    return Number(raw?.total) || 0;
  }

  private async sumDriveBytes(groupId: number): Promise<number> {
    const raw = await this.driveRepository
      .createQueryBuilder('drive')
      .select('COALESCE(SUM(drive.size), 0)', 'total')
      .where('drive.group_id = :groupId', { groupId })
      .getRawOne<{ total: string | number }>();
    return Number(raw?.total) || 0;
  }
}
