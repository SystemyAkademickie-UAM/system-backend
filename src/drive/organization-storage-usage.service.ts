import { existsSync } from 'node:fs';
import { copyFile, mkdir, open, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import {
  DRIVE_DEFAULT_ORGANIZATION_ID,
  DRIVE_MIME_SNIFF_BYTES,
  resolveDriveStorageRoot,
} from '../constants/drive-service-constants';
import {
  ORGANIZATION_STORAGE_USAGE_CACHE_TTL_MS,
  resolveOrganizationStorageQuotaBytes,
} from '../constants/organization-storage-constants';
import { LECTURER_ROLE_NAME } from '../constants/role-name-constants';
import { AccountEntity } from '../database/entities/account.entity';
import { DriveEntity } from '../database/entities/drive.entity';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { OrganizationEntity } from '../database/entities/organization.entity';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OrganizationStorageUsage = {
  quotaBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
  fileCount: number;
};

export type OrganizationStorageFile = {
  ref: string;
  size: number;
  mimeType: string;
  createdAt: Date;
};

export type OrganizationStorageUsageOptions = {
  /** When true, a group banner found outside the organization folder is copied into it. */
  syncLegacyCopies: boolean;
};

export type OrganizationFileBannerGroup = {
  id: number;
  name: string;
};

export type OrganizationFileRemovalPlan = {
  disposition: 'missing' | 'foreign' | 'owned';
  absolutePaths: string[];
  releasedBytes: number;
  mimeType: string;
  deleteDriveRow: boolean;
  bannerGroups: OrganizationFileBannerGroup[];
};

type StoredFileFacts = {
  size: number;
  mimeType: string;
};

type CachedOrganizationFiles = {
  expiresAt: number;
  files: OrganizationStorageFile[];
};

/**
 * Counts organization drive bytes the same way the admin storage page does.
 * Upload checks use a read-only scan. The admin page may still copy a legacy banner into the org folder.
 * The file list is cached per organization; quota is read from the organization row on each call.
 */
@Injectable()
export class OrganizationStorageUsageService {
  private readonly fileCache = new Map<number, CachedOrganizationFiles>();

  private readonly organizationLocks = new Map<number, Promise<void>>();

  constructor(
    @InjectRepository(OrganizationEntity)
    private readonly organizationRepository: Repository<OrganizationEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(GroupEntity)
    private readonly groupRepository: Repository<GroupEntity>,
    @InjectRepository(DriveEntity)
    private readonly driveRepository: Repository<DriveEntity>,
    @Optional()
    @InjectRepository(GroupAttachmentEntity)
    private readonly groupAttachmentRepository?: Repository<GroupAttachmentEntity>,
  ) {}

  /**
   * Attachment bytes stored for one organization. Zero when the table is empty or the repository is absent.
   */
  async sumAttachmentBytes(organizationId: number): Promise<number> {
    if (!this.groupAttachmentRepository) {
      return 0;
    }
    try {
      const raw = await this.groupAttachmentRepository
        .createQueryBuilder('attachment')
        .select('COALESCE(SUM(attachment.size_bytes), 0)', 'total')
        .where('attachment.organization_id = :organizationId', { organizationId })
        .getRawOne<{ total: string | number }>();
      return Number(raw?.total) || 0;
    } catch {
      return 0;
    }
  }

  /**
   * Serializes check-and-write (and administrator delete) for one organization in this process.
   */
  async withOrganizationLock<T>(organizationId: number, action: () => Promise<T>): Promise<T> {
    const previous = this.organizationLocks.get(organizationId) ?? Promise.resolve();
    let releaseLock = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const tail = previous.then(() => gate);
    this.organizationLocks.set(organizationId, tail);
    await previous.catch(() => undefined);
    try {
      return await action();
    } finally {
      releaseLock();
      if (this.organizationLocks.get(organizationId) === tail) {
        this.organizationLocks.delete(organizationId);
      }
    }
  }

  /**
   * Drops the cached file list so the next read sees a post, remove, or administrator delete.
   */
  invalidate(organizationId: number): void {
    this.fileCache.delete(organizationId);
  }

  /**
   * Quota and bytes currently counted for the organization.
   * `syncLegacyCopies: false` is read-only and may reuse a scan from the last 10 seconds.
   */
  async getUsage(
    organizationId: number,
    options: OrganizationStorageUsageOptions,
  ): Promise<OrganizationStorageUsage> {
    const files = await this.scanOrganizationFiles(organizationId, options);
    return this.summarize(organizationId, files);
  }

  /**
   * File list behind the admin storage page. Does not change which bytes are counted.
   */
  async scanOrganizationFiles(
    organizationId: number,
    options: OrganizationStorageUsageOptions,
  ): Promise<OrganizationStorageFile[]> {
    if (!options.syncLegacyCopies) {
      const cached = this.fileCache.get(organizationId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.files;
      }
    }
    const files = await this.scanUncached(organizationId, options.syncLegacyCopies);
    this.fileCache.set(organizationId, {
      expiresAt: Date.now() + ORGANIZATION_STORAGE_USAGE_CACHE_TTL_MS,
      files,
    });
    return files;
  }

  /**
   * Decides whether a ref may be deleted for this organization, without changing disk or the database.
   */
  async planRemoval(organizationId: number, ref: string): Promise<OrganizationFileRemovalPlan> {
    const row = await this.driveRepository.findOne({ where: { ref } });
    const orgPath = buildAbsoluteDriveObjectPath(organizationId, ref);
    const orgFile = await this.readStoredFile(orgPath);
    const rowIsForeign = row !== null && row.organizationId !== organizationId;
    if (rowIsForeign) {
      return emptyPlan('foreign');
    }
    const bannerGroups = await this.findBannerGroups(organizationId, ref);
    if (orgFile) {
      return {
        disposition: 'owned',
        absolutePaths: [orgPath],
        releasedBytes: orgFile.size,
        mimeType: orgFile.mimeType,
        deleteDriveRow: row?.organizationId === organizationId,
        bannerGroups,
      };
    }
    if (row && row.organizationId === organizationId) {
      const legacy = await this.findLegacyFile(organizationId, ref);
      return {
        disposition: 'owned',
        absolutePaths: legacy ? [legacy.path] : [],
        releasedBytes: legacy ? legacy.facts.size : row.size,
        mimeType: legacy ? legacy.facts.mimeType : row.mimeType,
        deleteDriveRow: true,
        bannerGroups,
      };
    }
    if (bannerGroups.length > 0) {
      const legacy = await this.findLegacyFile(organizationId, ref);
      if (legacy) {
        return {
          disposition: 'owned',
          absolutePaths: [legacy.path],
          releasedBytes: legacy.facts.size,
          mimeType: legacy.facts.mimeType,
          deleteDriveRow: false,
          bannerGroups,
        };
      }
    }
    const elsewhere = await this.findLegacyFile(organizationId, ref);
    if (elsewhere) {
      return emptyPlan('foreign');
    }
    return emptyPlan('missing');
  }

  /**
   * Deletes the planned files and this organization's drive row, then drops the usage cache.
   */
  async commitRemoval(
    organizationId: number,
    ref: string,
    plan: OrganizationFileRemovalPlan,
  ): Promise<void> {
    for (const absolutePath of plan.absolutePaths) {
      try {
        await unlink(absolutePath);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'ENOENT') {
          throw error;
        }
      }
    }
    if (plan.deleteDriveRow) {
      await this.driveRepository.delete({ ref, organizationId });
    }
    this.invalidate(organizationId);
  }

  private async summarize(
    organizationId: number,
    files: OrganizationStorageFile[],
  ): Promise<OrganizationStorageUsage> {
    const quotaBytes = await this.resolveQuotaBytes(organizationId);
    let usedBytes = 0;
    for (const file of files) {
      usedBytes += file.size;
    }
    usedBytes += await this.sumAttachmentBytes(organizationId);
    const availableBytes = Math.max(0, quotaBytes - usedBytes);
    const usagePercent = quotaBytes > 0
      ? Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10)
      : 0;
    return {
      quotaBytes,
      usedBytes,
      availableBytes,
      usagePercent,
      fileCount: files.length,
    };
  }

  private async resolveQuotaBytes(organizationId: number): Promise<number> {
    const organization = await this.organizationRepository.findOne({
      where: { id: organizationId },
    });
    return Number(organization?.storageQuotaBytes) || resolveOrganizationStorageQuotaBytes();
  }

  /**
   * Same three sources as the previous admin scan: org folder, group banners stored elsewhere, then database rows with no file.
   */
  private async scanUncached(
    organizationId: number,
    syncLegacyCopies: boolean,
  ): Promise<OrganizationStorageFile[]> {
    const driveRoot = join(resolveDriveStorageRoot(), 'drive');
    const orgFolder = join(driveRoot, String(organizationId));
    const diskFiles: OrganizationStorageFile[] = [];
    const scannedRefs = new Set<string>();

    if (existsSync(orgFolder)) {
      try {
        const entries = await readdir(orgFolder, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile()) {
            continue;
          }
          const filename = entry.name.trim();
          if (!UUID_V4_REGEX.test(filename)) {
            continue;
          }
          const filePath = join(orgFolder, filename);
          const facts = await this.readStoredFile(filePath);
          if (!facts) {
            continue;
          }
          let createdAt = new Date();
          try {
            const fileStat = await stat(filePath);
            createdAt = fileStat.birthtime ?? fileStat.mtime;
          } catch {
            createdAt = new Date();
          }
          diskFiles.push({
            ref: filename,
            size: facts.size,
            mimeType: facts.mimeType,
            createdAt,
          });
          scannedRefs.add(filename);
        }
      } catch {
        // Ignore directory read failure
      }
    }

    try {
      const teacherAccounts = await this.accountRepository.find({
        where: { organizationId, role: LECTURER_ROLE_NAME },
      });
      const teacherAccountIds = teacherAccounts.map((account) => account.id);
      if (teacherAccountIds.length > 0) {
        const groups = await this.groupRepository.find({
          where: { teacherAccountId: In(teacherAccountIds) },
          select: ['id', 'imageRef'],
        });
        for (const group of groups) {
          const bannerRef = group.imageRef?.trim();
          if (!bannerRef || !UUID_V4_REGEX.test(bannerRef) || scannedRefs.has(bannerRef)) {
            continue;
          }
          const located = await this.locateBannerFile(driveRoot, orgFolder, bannerRef);
          if (!located) {
            continue;
          }
          if (syncLegacyCopies && located.path !== join(orgFolder, bannerRef)) {
            try {
              await mkdir(orgFolder, { recursive: true });
              await copyFile(located.path, join(orgFolder, bannerRef));
            } catch {
              // Non-critical copy error
            }
          }
          diskFiles.push({
            ref: bannerRef,
            size: located.facts.size,
            mimeType: located.facts.mimeType,
            createdAt: located.createdAt,
          });
          scannedRefs.add(bannerRef);
        }
      }
    } catch {
      // Ignore group query failure
    }

    try {
      const dbRecords = await this.driveRepository.find({
        where: { organizationId },
      });
      for (const record of dbRecords) {
        if (scannedRefs.has(record.ref)) {
          continue;
        }
        diskFiles.push({
          ref: record.ref,
          size: record.size,
          mimeType: record.mimeType,
          createdAt: record.createdAt,
        });
        scannedRefs.add(record.ref);
      }
    } catch {
      // Ignore DB errors if drive table is not populated
    }

    diskFiles.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
    return diskFiles;
  }

  private async locateBannerFile(
    driveRoot: string,
    orgFolder: string,
    bannerRef: string,
  ): Promise<{ path: string; facts: StoredFileFacts; createdAt: Date } | null> {
    const directOrgPath = join(orgFolder, bannerRef);
    const defaultPath = join(driveRoot, String(DRIVE_DEFAULT_ORGANIZATION_ID), bannerRef);
    let foundPath: string | null = null;
    if (existsSync(directOrgPath)) {
      foundPath = directOrgPath;
    } else if (existsSync(defaultPath)) {
      foundPath = defaultPath;
    } else if (existsSync(driveRoot)) {
      try {
        const dirs = await readdir(driveRoot, { withFileTypes: true });
        for (const dir of dirs) {
          if (!dir.isDirectory()) {
            continue;
          }
          const candidate = join(driveRoot, dir.name, bannerRef);
          if (existsSync(candidate)) {
            foundPath = candidate;
            break;
          }
        }
      } catch {
        // Ignore traversal errors
      }
    }
    if (!foundPath) {
      return null;
    }
    const facts = await this.readStoredFile(foundPath);
    if (!facts) {
      return null;
    }
    let createdAt = new Date();
    try {
      const fileStat = await stat(foundPath);
      createdAt = fileStat.birthtime ?? fileStat.mtime;
    } catch {
      createdAt = new Date();
    }
    return { path: foundPath, facts, createdAt };
  }

  private async findLegacyFile(
    organizationId: number,
    ref: string,
  ): Promise<{ path: string; facts: StoredFileFacts } | null> {
    const driveRoot = join(resolveDriveStorageRoot(), 'drive');
    const orgFolderName = String(organizationId);
    if (organizationId !== DRIVE_DEFAULT_ORGANIZATION_ID) {
      const defaultPath = join(driveRoot, String(DRIVE_DEFAULT_ORGANIZATION_ID), ref);
      const defaultFacts = await this.readStoredFile(defaultPath);
      if (defaultFacts) {
        return { path: defaultPath, facts: defaultFacts };
      }
    }
    if (!existsSync(driveRoot)) {
      return null;
    }
    try {
      const dirs = await readdir(driveRoot, { withFileTypes: true });
      for (const dir of dirs) {
        if (!dir.isDirectory() || dir.name === orgFolderName || dir.name === String(DRIVE_DEFAULT_ORGANIZATION_ID)) {
          continue;
        }
        const candidate = join(driveRoot, dir.name, ref);
        const facts = await this.readStoredFile(candidate);
        if (facts) {
          return { path: candidate, facts };
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  private async findBannerGroups(
    organizationId: number,
    ref: string,
  ): Promise<OrganizationFileBannerGroup[]> {
    const teachers = await this.accountRepository.find({
      where: { organizationId, role: LECTURER_ROLE_NAME },
    });
    if (teachers.length === 0) {
      return [];
    }
    const groups = await this.groupRepository.find({
      where: {
        teacherAccountId: In(teachers.map((teacher) => teacher.id)),
        imageRef: ref,
      },
    });
    const matches: OrganizationFileBannerGroup[] = [];
    for (const group of groups) {
      if (group.imageRef?.trim() !== ref) {
        continue;
      }
      matches.push({ id: group.id, name: group.name });
    }
    return matches;
  }

  private async readStoredFile(absolutePath: string): Promise<StoredFileFacts | null> {
    try {
      const fileStat = await stat(absolutePath);
      if (!fileStat.isFile()) {
        return null;
      }
      const handle = await open(absolutePath, 'r');
      try {
        const header = Buffer.alloc(DRIVE_MIME_SNIFF_BYTES);
        await handle.read(header, 0, DRIVE_MIME_SNIFF_BYTES, 0);
        return { size: fileStat.size, mimeType: detectMimeTypeFromBuffer(header) };
      } finally {
        await handle.close();
      }
    } catch {
      return null;
    }
  }
}

function buildAbsoluteDriveObjectPath(organizationId: number, objectId: string): string {
  return join(resolveDriveStorageRoot(), 'drive', String(organizationId), objectId);
}

function emptyPlan(disposition: 'missing' | 'foreign'): OrganizationFileRemovalPlan {
  return {
    disposition,
    absolutePaths: [],
    releasedBytes: 0,
    mimeType: '',
    deleteDriveRow: false,
    bannerGroups: [],
  };
}

function detectMimeTypeFromBuffer(buffer: Buffer): string {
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
