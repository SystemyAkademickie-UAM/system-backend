import { HttpException, HttpStatus } from '@nestjs/common';

import {
  GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE,
  GROUP_ATTACHMENT_FILE_TOO_LARGE_MESSAGE,
  GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE,
  GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_MESSAGE,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
} from '../constants/group-attachment-constants';
import { STORAGE_QUOTA_EXCEEDED_CODE } from '../constants/organization-storage-constants';
import type { OrganizationStorageUsage } from '../drive/organization-storage-usage.service';

export function assertAttachmentFileSize(requestedBytes: number): void {
  if (requestedBytes <= GROUP_ATTACHMENT_MAX_FILE_BYTES) {
    return;
  }
  throw new HttpException(
    {
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE,
      message: GROUP_ATTACHMENT_FILE_TOO_LARGE_MESSAGE,
    },
    HttpStatus.PAYLOAD_TOO_LARGE,
  );
}

export function assertGroupAttachmentQuota(
  usedBytes: number,
  quotaBytes: number,
  requestedBytes: number,
): void {
  if (usedBytes + requestedBytes <= quotaBytes) {
    return;
  }
  throw new HttpException(
    {
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE,
      message: GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_MESSAGE,
      quotaBytes,
      usedBytes,
      availableBytes: Math.max(0, quotaBytes - usedBytes),
      requestedBytes,
    },
    HttpStatus.PAYLOAD_TOO_LARGE,
  );
}

export function assertOrganizationAttachmentQuota(
  usage: OrganizationStorageUsage,
  requestedBytes: number,
): void {
  if (usage.usedBytes + requestedBytes <= usage.quotaBytes) {
    return;
  }
  throw new HttpException(
    {
      statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
      code: STORAGE_QUOTA_EXCEEDED_CODE,
      quotaBytes: usage.quotaBytes,
      usedBytes: usage.usedBytes,
      availableBytes: usage.availableBytes,
      requestedBytes,
    },
    HttpStatus.PAYLOAD_TOO_LARGE,
  );
}
