import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';

import { SessionService, type SessionSubject } from '../auth/session/session.service';
import { DriveEntity } from '../database/entities/drive.entity';
import { SERVICES_DRIVE_MIME_TYPE_MAX_LENGTH } from '../constants/database-entity-constants';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import {
  DRIVE_ALLOWED_IMAGE_MIME_TYPES,
  DRIVE_API_JSON_STATUS_FORBIDDEN,
  DRIVE_API_JSON_STATUS_OK,
  DRIVE_DEFAULT_ORGANIZATION_ID,
  DRIVE_FILE_TOO_LARGE_MESSAGE,
  DRIVE_MAX_FILE_BYTES,
  DRIVE_MIME_SNIFF_BYTES,
  DRIVE_PURPOSE_BANNER,
  DRIVE_PURPOSE_ENTRY,
  resolveDriveStorageRoot,
} from '../constants/drive-service-constants';
import { toInternalGroupId } from '../constants/group-api-constants';
import {
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
} from '../constants/group-attachment-constants';
import { ENTRY_IMAGE_MAX_DIMENSION, ENTRY_IMAGE_OUTPUT_MIME } from '../constants/image-optimizer-constants';
import { STORAGE_QUOTA_EXCEEDED_CODE } from '../constants/organization-storage-constants';
import { assertGroupAttachmentQuota } from '../group-attachments/group-attachment-quota';
import {
  ORGANIZATION_LOG_CATEGORY_ORGANIZATION,
  ORGANIZATION_LOG_FILE_KIND_FILE,
  ORGANIZATION_LOG_FILE_KIND_IMAGE,
  ORGANIZATION_LOG_KIND_FILE_REMOVED,
  ORGANIZATION_LOG_KIND_FILE_STORED,
} from '../constants/organization-log-constants';
import { ADMINISTRATOR_ROLE_NAME, LECTURER_ROLE_NAME } from '../constants/role-name-constants';
import { OrganizationLogService } from '../organization-log/organization-log.service';
import { UserRolesService } from '../user-roles/user-roles-service';
import { GroupStorageUsageService } from './group-storage-usage.service';
import { ImageOptimizerService } from './image-optimizer.service';
import { OrganizationStorageUsageService } from './organization-storage-usage.service';

type DriveHttpMethod = 'post' | 'remove';

type DrivePurpose = typeof DRIVE_PURPOSE_ENTRY | typeof DRIVE_PURPOSE_BANNER;

type DriveCommandPayload = {
  auth?: string;
  drive: {
    method: DriveHttpMethod;
    driveRef: string;
    size: number;
    organizationId?: number;
    purpose?: DrivePurpose;
    groupId?: number;
  };
};

export type DriveHandleResponseBody = {
  statusCode: number;
  method: DriveHttpMethod;
  driveRef: string;
  size: number;
  mimeType?: string;
  originalSize?: number;
  width?: number | null;
  height?: number | null;
};

export type StorageUsageResponse = {
  quotaBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
  maxFileSizeBytes: number;
  entryImageMaxFileBytes: number;
  entryImageMaxDimension: number;
};

type DriveHandleInput = {
  req: Request;
  jsonField: unknown;
  bannerFile: Express.Multer.File | undefined;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseDriveCommandJson(raw: unknown): DriveCommandPayload | null {
  if (typeof raw !== 'string') {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) {
    return null;
  }
  const authValue = parsed['auth'];
  const driveValue = parsed['drive'];
  if (!isRecord(driveValue)) {
    return null;
  }
  if (authValue !== undefined && typeof authValue !== 'string') {
    return null;
  }
  const methodValue = driveValue['method'];
  const driveRefValue = driveValue['driveRef'];
  const sizeValue = driveValue['size'];
  const organizationIdValue = driveValue['organizationId'];
  const purposeValue = driveValue['purpose'];
  const groupIdValue = driveValue['groupId'];
  if (methodValue !== 'post' && methodValue !== 'remove') {
    return null;
  }
  if (
    purposeValue !== undefined
    && purposeValue !== null
    && purposeValue !== DRIVE_PURPOSE_ENTRY
    && purposeValue !== DRIVE_PURPOSE_BANNER
  ) {
    return null;
  }
  if (typeof driveRefValue !== 'string' || typeof sizeValue !== 'number' || !Number.isFinite(sizeValue)) {
    return null;
  }
  if (
    organizationIdValue !== undefined &&
    organizationIdValue !== null &&
    (typeof organizationIdValue !== 'number' || !Number.isFinite(organizationIdValue))
  ) {
    return null;
  }
  if (
    groupIdValue !== undefined &&
    groupIdValue !== null &&
    (typeof groupIdValue !== 'number' || !Number.isFinite(groupIdValue))
  ) {
    return null;
  }
  const organizationId =
    typeof organizationIdValue === 'number' && Number.isFinite(organizationIdValue)
      ? organizationIdValue
      : undefined;
  const groupId =
    typeof groupIdValue === 'number' && Number.isFinite(groupIdValue)
      ? groupIdValue
      : undefined;
  return {
    auth: typeof authValue === 'string' ? authValue : undefined,
    drive: {
      method: methodValue,
      driveRef: driveRefValue,
      size: sizeValue,
      organizationId,
      purpose: purposeValue === DRIVE_PURPOSE_ENTRY || purposeValue === DRIVE_PURPOSE_BANNER
        ? purposeValue
        : undefined,
      groupId,
    },
  };
}

function sessionOrganizationId(organizationId: number | null | undefined): number | null {
  if (organizationId === null || organizationId === undefined) {
    return null;
  }
  if (!Number.isFinite(organizationId) || organizationId <= 0) {
    return null;
  }
  return organizationId;
}

function buildAbsoluteDriveObjectPath(organizationId: number, objectId: string): string {
  return join(resolveDriveStorageRoot(), 'drive', String(organizationId), objectId);
}

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Detects MIME type from the first bytes of a file buffer (magic bytes).
 * Supports PNG, JPEG, GIF, and WebP formats.
 */
function detectMimeType(buffer: Buffer): string {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 6 && buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) {
    return 'image/gif';
  }
  if (buffer.length >= 12 && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) {
    return 'image/webp';
  }
  return 'application/octet-stream';
}

/**
 * Stores banner binaries under `<DRIVE_STORAGE_ROOT>/drive/<organizationId>/<uuid>` and removes them on request.
 */
@Injectable()
export class DriveService {
  constructor(
    private readonly sessionService: SessionService,
    private readonly userRolesService: UserRolesService,
    @Optional() private readonly organizationLogService?: OrganizationLogService,
    @Optional()
    @InjectRepository(DriveEntity)
    private readonly driveRepository?: Repository<DriveEntity>,
    @Optional() private readonly imageOptimizer?: ImageOptimizerService,
    @Optional() private readonly storageUsage?: OrganizationStorageUsageService,
    @Optional() private readonly groupAccessPolicy?: GroupAccessPolicy,
    @Optional() private readonly groupStorageUsage?: GroupStorageUsageService,
  ) { }

  /**
   * Lecturer or organization-administrator usage for the session's own organization.
   * When `groupIdRaw` is a public group id, returns the unified group quota instead.
   */
  async getStorageUsage(req: Request, groupIdRaw?: string): Promise<StorageUsageResponse> {
    if (groupIdRaw !== undefined && groupIdRaw !== '') {
      return this.getGroupStorageUsage(req, groupIdRaw);
    }
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    const organizationId = sessionOrganizationId(subject?.organizationId);
    if (subject === null || organizationId === null || !this.storageUsage) {
      throw new ForbiddenException('Not authorized');
    }
    const canUse = await this.canMutateDrive(subject, organizationId);
    if (!canUse) {
      throw new ForbiddenException('Not authorized');
    }
    const usage = await this.storageUsage.getUsage(organizationId, { syncLegacyCopies: false });
    return {
      quotaBytes: usage.quotaBytes,
      usedBytes: usage.usedBytes,
      availableBytes: usage.availableBytes,
      usagePercent: usage.usagePercent,
      maxFileSizeBytes: DRIVE_MAX_FILE_BYTES,
      entryImageMaxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
      entryImageMaxDimension: ENTRY_IMAGE_MAX_DIMENSION,
    };
  }

  async handleDrive(input: DriveHandleInput): Promise<DriveHandleResponseBody> {
    const payload = parseDriveCommandJson(input.jsonField);
    if (!payload) {
      throw new BadRequestException('json form field must be a valid JSON string');
    }
    const subject = await this.sessionService.resolveSubjectFromRequest(input.req, payload.auth);
    const organizationId = sessionOrganizationId(subject?.organizationId);
    const canUse = subject !== null
      && organizationId !== null
      && (await this.canMutateDrive(subject, organizationId));
    if (!canUse || subject === null || organizationId === null) {
      return {
        statusCode: DRIVE_API_JSON_STATUS_FORBIDDEN,
        method: payload.drive.method,
        driveRef: '',
        size: 0,
      };
    }
    if (payload.drive.method === 'post') {
      const stored = await this.postObject(
        organizationId,
        input.bannerFile,
        payload.drive.purpose,
        subject,
        payload.drive.groupId,
      );
      const loggedMime = payload.drive.purpose === DRIVE_PURPOSE_ENTRY
        ? (stored.mimeType ?? '')
        : (input.bannerFile?.mimetype ?? stored.mimeType ?? '');
      await this.recordFile(
        organizationId,
        subject.userId,
        ORGANIZATION_LOG_KIND_FILE_STORED,
        loggedMime,
        input.bannerFile?.originalname ?? stored.driveRef,
        stored.size,
      );
      return stored;
    }
    const removedFacts = await this.readStoredFacts(organizationId, payload.drive.driveRef);
    const removed = await this.removeStoredObject(organizationId, payload.drive.driveRef);
    if (removedFacts !== null) {
      await this.recordFile(
        organizationId,
        subject.userId,
        ORGANIZATION_LOG_KIND_FILE_REMOVED,
        removedFacts.mimeType,
        payload.drive.driveRef,
        removedFacts.size,
      );
    }
    return removed;
  }

  private async postObject(
    organizationId: number,
    bannerFile: Express.Multer.File | undefined,
    purpose: DrivePurpose | undefined,
    subject: SessionSubject,
    publicGroupId: number | undefined,
  ): Promise<DriveHandleResponseBody> {
    if (!bannerFile) {
      throw new BadRequestException('banner file is required for method post');
    }
    const originalSize = bannerFile.buffer.length;
    const isEntry = purpose === DRIVE_PURPOSE_ENTRY;
    this.assertDriveUploadSize(originalSize, isEntry);
    const internalGroupId = isEntry && publicGroupId !== undefined
      ? await this.resolveManagedGroupId(subject, publicGroupId)
      : null;
    let bytes = bannerFile.buffer;
    let mimeType = detectMimeType(bannerFile.buffer);
    if (!isAllowedDriveImageMime(mimeType)) {
      throw new BadRequestException('Only PNG, JPEG, GIF, and WebP images are allowed');
    }
    let width: number | null = null;
    let height: number | null = null;
    if (isEntry) {
      if (!this.imageOptimizer) {
        throw new BadRequestException('entry image optimizer is not available');
      }
      const optimized = await this.imageOptimizer.optimize(bannerFile.buffer);
      bytes = optimized.buffer;
      mimeType = ENTRY_IMAGE_OUTPUT_MIME;
      width = optimized.width;
      height = optimized.height;
    } else if (this.imageOptimizer) {
      const dimensions = await this.imageOptimizer.readDimensions(bannerFile.buffer);
      width = dimensions.width;
      height = dimensions.height;
    }
    const objectId = randomUUID();
    const absolutePath = buildAbsoluteDriveObjectPath(organizationId, objectId);
    await this.withOrganizationLock(organizationId, async () => {
      if (internalGroupId !== null) {
        await this.assertGroupQuota(internalGroupId, bytes.length);
      }
      await this.assertQuota(organizationId, bytes.length);
      await mkdir(dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, bytes);
      try {
        await this.driveRepository?.save({
          ref: objectId,
          size: bytes.length,
          mimeType: mimeType.slice(0, SERVICES_DRIVE_MIME_TYPE_MAX_LENGTH),
          createdAt: new Date(),
          organizationId,
          groupId: internalGroupId,
        });
      } catch (error) {
        if (isEntry) {
          await unlink(absolutePath).catch(() => undefined);
          throw error;
        }
        // Banner uploads keep the previous behavior: a database error does not fail the upload.
      }
      this.storageUsage?.invalidate(organizationId);
    });
    return {
      statusCode: DRIVE_API_JSON_STATUS_OK,
      method: 'post',
      driveRef: objectId,
      size: bytes.length,
      mimeType,
      originalSize,
      width,
      height,
    };
  }

  private async removeStoredObject(
    organizationId: number,
    driveRef: string,
  ): Promise<DriveHandleResponseBody> {
    return this.withOrganizationLock(organizationId, async () => {
      const removed = await this.removeObject(organizationId, driveRef);
      this.storageUsage?.invalidate(organizationId);
      return removed;
    });
  }

  private assertDriveUploadSize(originalSize: number, isEntry: boolean): void {
    const maxBytes = isEntry ? GROUP_ATTACHMENT_MAX_FILE_BYTES : DRIVE_MAX_FILE_BYTES;
    if (originalSize <= maxBytes) {
      return;
    }
    throw new PayloadTooLargeException(DRIVE_FILE_TOO_LARGE_MESSAGE);
  }

  private async getGroupStorageUsage(req: Request, groupIdRaw: string): Promise<StorageUsageResponse> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (subject === null || !this.groupAccessPolicy || !this.groupStorageUsage) {
      throw new ForbiddenException('Not authorized');
    }
    const publicGroupId = Number(groupIdRaw);
    if (!Number.isFinite(publicGroupId)) {
      throw new BadRequestException('groupId must be a public group id');
    }
    const groupId = toInternalGroupId(publicGroupId);
    await this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
    const usage = await this.groupStorageUsage.getUsage(groupId);
    return {
      quotaBytes: usage.quotaBytes,
      usedBytes: usage.usedBytes,
      availableBytes: usage.availableBytes,
      usagePercent: usage.usagePercent,
      maxFileSizeBytes: usage.maxFileBytes,
      entryImageMaxFileBytes: usage.maxFileBytes,
      entryImageMaxDimension: ENTRY_IMAGE_MAX_DIMENSION,
    };
  }

  private async resolveManagedGroupId(subject: SessionSubject, publicGroupId: number): Promise<number> {
    if (!this.groupAccessPolicy) {
      throw new ForbiddenException('Not authorized');
    }
    const groupId = toInternalGroupId(publicGroupId);
    await this.groupAccessPolicy.assertCanManageGroup(subject, groupId);
    return groupId;
  }

  private async assertGroupQuota(groupId: number, requestedBytes: number): Promise<void> {
    if (!this.groupStorageUsage) {
      throw new BadRequestException('group storage usage is not available');
    }
    const usage = await this.groupStorageUsage.getUsage(groupId);
    assertGroupAttachmentQuota(usage.usedBytes, GROUP_ATTACHMENT_GROUP_QUOTA_BYTES, requestedBytes);
  }

  private async assertQuota(organizationId: number, requestedBytes: number): Promise<void> {
    if (!this.storageUsage) {
      throw new BadRequestException('organization storage usage is not available');
    }
    const usage = await this.storageUsage.getUsage(organizationId, { syncLegacyCopies: false });
    if (usage.usedBytes + requestedBytes > usage.quotaBytes) {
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
  }

  private async withOrganizationLock<T>(organizationId: number, action: () => Promise<T>): Promise<T> {
    if (!this.storageUsage) {
      return action();
    }
    return this.storageUsage.withOrganizationLock(organizationId, action);
  }

  private async removeObject(organizationId: number, driveRef: string): Promise<DriveHandleResponseBody> {
    const trimmedRef = driveRef.trim();
    if (trimmedRef === '') {
      throw new BadRequestException('drive.driveRef is required for method remove');
    }
    if (!DriveService.isValidDriveRef(trimmedRef)) {
      throw new BadRequestException('Invalid driveRef format — expected UUID v4');
    }
    const absolutePath = buildAbsoluteDriveObjectPath(organizationId, trimmedRef);
    try {
      await unlink(absolutePath);
    } catch {
      // ignore missing files — removal is idempotent for clients
    }

    if (this.driveRepository) {
      try {
        await this.driveRepository.delete({ ref: trimmedRef, organizationId });
      } catch {
        // ignore DB delete failure
      }
    }

    return {
      statusCode: DRIVE_API_JSON_STATUS_OK,
      method: 'remove',
      driveRef: trimmedRef,
      size: 0,
    };
  }

  /**
   * Validates whether the given string is a valid UUID v4 drive reference.
   */
  private async readStoredFacts(
    organizationId: number,
    driveRef: string,
  ): Promise<{ size: number; mimeType: string } | null> {
    if (!DriveService.isValidDriveRef(driveRef.trim())) {
      return null;
    }
    const absolutePath = buildAbsoluteDriveObjectPath(organizationId, driveRef.trim());
    try {
      const fileStat = await stat(absolutePath);
      const handle = await open(absolutePath, 'r');
      const header = Buffer.alloc(DRIVE_MIME_SNIFF_BYTES);
      await handle.read(header, 0, DRIVE_MIME_SNIFF_BYTES, 0);
      await handle.close();
      return { size: fileStat.size, mimeType: detectMimeType(header) };
    } catch {
      return null;
    }
  }

  private async recordFile(
    organizationId: number | null,
    actorUserId: number | null,
    kind: string,
    mimeType: string,
    fileName: string,
    fileSizeBytes: number,
  ): Promise<void> {
    if (organizationId === null || actorUserId === null) {
      return;
    }
    await this.organizationLogService?.record({
      organizationId,
      category: ORGANIZATION_LOG_CATEGORY_ORGANIZATION,
      kind,
      actorUserId,
      fileKind: mimeType.startsWith('image/') ? ORGANIZATION_LOG_FILE_KIND_IMAGE : ORGANIZATION_LOG_FILE_KIND_FILE,
      fileName,
      fileSizeBytes,
    });
  }

  static isValidDriveRef(driveRef: string): boolean {
    return UUID_V4_REGEX.test(driveRef);
  }

  /**
   * Reads a stored drive object by its UUID reference and returns the raw bytes with detected MIME type.
   *
   * @param organizationId Organization segment for the storage path.
   * @param driveRef UUID v4 identifier of the stored object.
   * @returns Object containing the file buffer and detected content type.
   * @throws BadRequestException if driveRef is not a valid UUID.
   * @throws NotFoundException if the file does not exist on disk.
   */
  async serveObject(
    organizationId: number,
    driveRef: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    if (!DriveService.isValidDriveRef(driveRef)) {
      throw new BadRequestException('Invalid driveRef format — expected UUID v4');
    }

    if (this.driveRepository) {
      try {
        const dbRecord = await this.driveRepository.findOne({ where: { ref: driveRef } });
        if (dbRecord) {
          return this.readStoredObjectOrThrow(dbRecord.organizationId, driveRef);
        }
      } catch (err) {
        if (err instanceof NotFoundException || err instanceof BadRequestException) {
          throw err;
        }
      }
    }

    const primaryPath = buildAbsoluteDriveObjectPath(organizationId, driveRef);
    if (existsSync(primaryPath)) {
      const buffer = await readFile(primaryPath);
      return { buffer, contentType: detectMimeType(buffer) };
    }

    if (organizationId !== DRIVE_DEFAULT_ORGANIZATION_ID) {
      const defaultPath = buildAbsoluteDriveObjectPath(DRIVE_DEFAULT_ORGANIZATION_ID, driveRef);
      if (existsSync(defaultPath)) {
        const buffer = await readFile(defaultPath);
        return { buffer, contentType: detectMimeType(buffer) };
      }
    }

    throw new NotFoundException('Drive object not found');
  }

  private async canMutateDrive(
    subject: SessionSubject,
    organizationId: number,
  ): Promise<boolean> {
    if (this.groupAccessPolicy) {
      if (this.groupAccessPolicy.isSuper(subject)) {
        return true;
      }
      if (this.groupAccessPolicy.isOrgAdmin(subject, organizationId)) {
        return true;
      }
      const lecturerId = await this.groupAccessPolicy.lecturerAccountId(subject);
      return lecturerId !== null && subject.organizationId === organizationId;
    }
    const isLecturer = await this.userRolesService.userHasRole(subject.userId, LECTURER_ROLE_NAME);
    if (isLecturer) {
      return true;
    }
    if (typeof this.userRolesService.userHasRoleInOrganization !== 'function') {
      return false;
    }
    return this.userRolesService.userHasRoleInOrganization(
      subject.userId,
      organizationId,
      ADMINISTRATOR_ROLE_NAME,
    );
  }

  private async readStoredObjectOrThrow(
    organizationId: number,
    driveRef: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const absolutePath = buildAbsoluteDriveObjectPath(organizationId, driveRef);
    if (!existsSync(absolutePath)) {
      throw new NotFoundException('Drive object not found');
    }
    const buffer = await readFile(absolutePath);
    return { buffer, contentType: detectMimeType(buffer) };
  }
}

function isAllowedDriveImageMime(mimeType: string): boolean {
  return (DRIVE_ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}
