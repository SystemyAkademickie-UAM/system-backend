import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ForbiddenException, HttpException } from '@nestjs/common';
import type { Request } from 'express';
import sharp from 'sharp';

import { SERVICES_DRIVE_MIME_TYPE_MAX_LENGTH } from '../constants/database-entity-constants';
import { DRIVE_MAX_FILE_BYTES } from '../constants/drive-service-constants';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import {
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
} from '../constants/group-attachment-constants';
import { ENTRY_IMAGE_MAX_DIMENSION } from '../constants/image-optimizer-constants';
import {
  ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES,
  STORAGE_QUOTA_EXCEEDED_CODE,
} from '../constants/organization-storage-constants';
import { LECTURER_ROLE_NAME, ADMINISTRATOR_ROLE_NAME } from '../constants/role-name-constants';
import { DriveService } from './drive-service';
import { ImageOptimizerService } from './image-optimizer.service';
import { OrganizationStorageUsageService } from './organization-storage-usage.service';

const ORGANIZATION_ID = 7;
const INTERNAL_GROUP_ID = 12;
const PUBLIC_GROUP_ID = INTERNAL_GROUP_ID + GROUP_RESPONSE_GROUP_ID_OFFSET;

describe('DriveService entry uploads', () => {
  let storageRoot: string;
  let previousStorageRoot: string | undefined;
  let quotaBytes: number;
  let sessionOrganizationId: number | null;
  let sessionUserId: number;
  let isLecturer: boolean;
  let isAdministrator: boolean;
  let driveRows: Array<Record<string, unknown>>;
  let saveError: Error | null;
  let service: DriveService;
  let usage: OrganizationStorageUsageService;
  let organizationLog: { record: jest.Mock };

  beforeEach(async () => {
    previousStorageRoot = process.env.DRIVE_STORAGE_ROOT;
    storageRoot = await mkdtemp(join(tmpdir(), 'maq-drive-'));
    process.env.DRIVE_STORAGE_ROOT = storageRoot;
    quotaBytes = ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES;
    sessionOrganizationId = ORGANIZATION_ID;
    sessionUserId = 3;
    isLecturer = true;
    isAdministrator = false;
    driveRows = [];
    saveError = null;
    organizationLog = { record: jest.fn().mockResolvedValue(undefined) };

    const organizationRepository = {
      findOne: jest.fn(async () => ({ id: ORGANIZATION_ID, storageQuotaBytes: quotaBytes })),
    };
    const accountRepository = { find: jest.fn(async () => []) };
    const groupRepository = { find: jest.fn(async () => []) };
    const driveRepository = {
      find: jest.fn(async () => driveRows.filter((row) => row['organizationId'] === ORGANIZATION_ID)),
      findOne: jest.fn(async ({ where }: { where: { ref: string } }) => (
        driveRows.find((row) => row['ref'] === where.ref) ?? null
      )),
      save: jest.fn(async (row: Record<string, unknown>) => {
        if (saveError) {
          throw saveError;
        }
        driveRows.push(row);
        return row;
      }),
      delete: jest.fn(async ({ ref }: { ref: string }) => {
        driveRows = driveRows.filter((row) => row['ref'] !== ref);
        return { affected: 1 };
      }),
    };
    usage = new OrganizationStorageUsageService(
      organizationRepository as never,
      accountRepository as never,
      groupRepository as never,
      driveRepository as never,
    );
    const sessionService = {
      resolveSubjectFromRequest: jest.fn(async () => ({
        userId: sessionUserId,
        organizationId: sessionOrganizationId,
      })),
    };
    const userRolesService = {
      userHasRole: jest.fn(async (_userId: number, role: string) => (
        role === LECTURER_ROLE_NAME ? isLecturer : false
      )),
      userHasRoleInOrganization: jest.fn(async (_userId: number, _organizationId: number, role: string) => (
        role === ADMINISTRATOR_ROLE_NAME ? isAdministrator : false
      )),
    };
    const groupAccessPolicy = {
      isSuper: () => false,
      isOrgAdmin: () => isAdministrator,
      lecturerAccountId: jest.fn(async () => (isLecturer ? 1 : null)),
      assertCanManageGroup: jest.fn(async () => ORGANIZATION_ID),
    };
    const groupStorageUsage = {
      getUsage: jest.fn(async (groupId: number) => {
        const usedBytes = driveRows
          .filter((row) => row['groupId'] === groupId)
          .reduce((sum, row) => sum + Number(row['size']), 0);
        return {
          usedBytes,
          quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
          availableBytes: Math.max(0, GROUP_ATTACHMENT_GROUP_QUOTA_BYTES - usedBytes),
          usagePercent: 0,
          maxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
        };
      }),
    };
    service = new DriveService(
      sessionService as never,
      userRolesService as never,
      organizationLog as never,
      driveRepository as never,
      new ImageOptimizerService(),
      usage,
      groupAccessPolicy as never,
      groupStorageUsage as never,
    );
  });

  afterEach(async () => {
    if (previousStorageRoot === undefined) {
      delete process.env.DRIVE_STORAGE_ROOT;
    } else {
      process.env.DRIVE_STORAGE_ROOT = previousStorageRoot;
    }
    await rm(storageRoot, { recursive: true, force: true });
  });

  it('stores the optimized entry size and counts those bytes', async () => {
    const png = await noisyPng(180, 120);
    const stored = await post(png, { purpose: 'entry' });

    expect(stored.mimeType).toBe('image/webp');
    expect(stored.mimeType?.length ?? 0).toBeLessThanOrEqual(SERVICES_DRIVE_MIME_TYPE_MAX_LENGTH);
    expect(stored.mimeType?.length ?? 0).toBeGreaterThan(0);
    expect(stored.originalSize).toBe(png.length);
    expect(stored.size).toBeLessThan(png.length);
    expect(stored.width).toBe(180);
    expect(stored.height).toBe(120);
    const onDisk = await readFile(objectPath(stored.driveRef));
    expect(onDisk.length).toBe(stored.size);
    expect(onDisk.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(onDisk.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const usageSnapshot = await usage.getUsage(ORGANIZATION_ID, { syncLegacyCopies: false });
    expect(usageSnapshot.usedBytes).toBe(stored.size);
    expect(driveRows).toEqual([
      expect.objectContaining({
        ref: stored.driveRef,
        size: stored.size,
        mimeType: 'image/webp',
        organizationId: ORGANIZATION_ID,
      }),
    ]);
  });

  it('returns 413 and writes nothing when the optimized image does not fit', async () => {
    quotaBytes = 1;
    const png = await sharp({
      create: { width: 32, height: 32, channels: 3, background: 'blue' },
    }).png().toBuffer();

    try {
      await post(png, { purpose: 'entry' });
      throw new Error('expected quota rejection');
    } catch (error) {
      if (error instanceof Error && error.message === 'expected quota rejection') {
        throw error;
      }
      const httpError = error as HttpException;
      expect(httpError.getStatus()).toBe(413);
      const body = httpError.getResponse() as {
        code: string;
        quotaBytes: number;
        usedBytes: number;
        requestedBytes: number;
      };
      expect(body.code).toBe(STORAGE_QUOTA_EXCEEDED_CODE);
      expect(body.quotaBytes).toBe(1);
      expect(body.usedBytes).toBe(0);
      expect(body.requestedBytes).toBeGreaterThan(1);
    }
    await expect(readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)))).rejects.toThrow();
    expect(driveRows).toHaveLength(0);
    expect(organizationLog.record).not.toHaveBeenCalled();
  });

  it('accepts a banner that fits the remaining quota exactly', async () => {
    const existing = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'navy' },
    }).png().toBuffer();
    const banner = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'maroon' },
    }).png().toBuffer();
    quotaBytes = existing.length + banner.length;
    await writeRawObject(ORGANIZATION_ID, randomUUID(), existing);

    const stored = await post(banner, { purpose: 'banner' });

    expect(stored.size).toBe(banner.length);
    expect(stored.originalSize).toBe(banner.length);
    const usageSnapshot = await usage.getUsage(ORGANIZATION_ID, { syncLegacyCopies: false });
    expect(usageSnapshot.usedBytes).toBe(quotaBytes);
  });

  it('lets only one of two parallel uploads through when together they exceed the quota', async () => {
    const first = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'teal' },
    }).png().toBuffer();
    const second = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'olive' },
    }).png().toBuffer();
    quotaBytes = Math.max(first.length, second.length) + 10;

    const results = await Promise.allSettled([
      post(first, { purpose: 'banner' }),
      post(second, { purpose: 'banner' }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const failure = (rejected[0] as PromiseRejectedResult).reason as HttpException;
    expect(failure.getStatus()).toBe(413);
    expect(failure.getResponse()).toMatchObject({
      statusCode: 413,
      code: STORAGE_QUOTA_EXCEEDED_CODE,
      quotaBytes,
    });
    const names = await readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)));
    expect(names).toHaveLength(1);
  });

  it('ignores a client organization id on post and remove', async () => {
    const banner = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'gray' },
    }).png().toBuffer();
    const stored = await post(banner, { purpose: 'banner', organizationId: 99 });

    expect(await readFile(objectPath(stored.driveRef))).toEqual(banner);
    await expect(readdir(join(storageRoot, 'drive', '99'))).rejects.toThrow();

    const removed = await service.handleDrive({
      req: {} as Request,
      jsonField: JSON.stringify({
        drive: { method: 'remove', driveRef: stored.driveRef, size: 0, organizationId: 99 },
      }),
      bannerFile: undefined,
    });
    expect(removed.statusCode).toBe(200);
    await expect(readFile(objectPath(stored.driveRef))).rejects.toThrow();
  });

  it('stores a banner byte for byte and does not optimize it', async () => {
    const png = await sharp({
      create: { width: 12, height: 9, channels: 3, background: 'green' },
    }).png().toBuffer();

    const stored = await post(png, { purpose: 'banner' });
    const onDisk = await readFile(objectPath(stored.driveRef));

    expect(onDisk.equals(png)).toBe(true);
    expect(stored.size).toBe(png.length);
    expect(stored.originalSize).toBe(png.length);
    expect(stored.mimeType).toBe('image/png');
    expect(stored.width).toBe(12);
    expect(stored.height).toBe(9);
  });

  it('removes an entry file when saving the drive row fails', async () => {
    saveError = new Error('db down');
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: 'navy' },
    }).png().toBuffer();

    await expect(post(png, { purpose: 'entry' })).rejects.toThrow('db down');
    expect(await readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)))).toEqual([]);
  });

  it('keeps a banner file when saving the drive row fails', async () => {
    saveError = new Error('db down');
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'olive' },
    }).png().toBuffer();

    const stored = await post(png, { purpose: 'banner' });

    expect(await readFile(objectPath(stored.driveRef))).toEqual(png);
  });

  it('counts and serves a pre-existing uncompressed file without rewriting it', async () => {
    const png = await sharp({
      create: { width: 25, height: 15, channels: 3, background: 'purple' },
    }).png().toBuffer();
    const ref = randomUUID();
    await writeRawObject(ORGANIZATION_ID, ref, png);
    const before = await readFile(objectPath(ref));

    const usageBefore = await usage.getUsage(ORGANIZATION_ID, { syncLegacyCopies: false });
    expect(usageBefore.usedBytes).toBe(png.length);
    const served = await service.serveObject(ORGANIZATION_ID, ref);
    expect(served.buffer.equals(png)).toBe(true);
    expect(served.contentType).toBe('image/png');

    await post(await sharp({
      create: { width: 20, height: 20, channels: 3, background: 'black' },
    }).png().toBuffer(), { purpose: 'entry' });

    const after = await readFile(objectPath(ref));
    expect(after.equals(before)).toBe(true);
    const servedAgain = await service.serveObject(ORGANIZATION_ID, ref);
    expect(servedAgain.buffer.equals(png)).toBe(true);
  });

  it('accepts an entry image between the banner limit and the attachment limit', async () => {
    const png = await pngLargerThan(DRIVE_MAX_FILE_BYTES);
    expect(png.length).toBeGreaterThan(DRIVE_MAX_FILE_BYTES);
    expect(png.length).toBeLessThanOrEqual(GROUP_ATTACHMENT_MAX_FILE_BYTES);

    const stored = await post(png, { purpose: 'entry' });

    expect(stored.statusCode).toBe(200);
    expect(stored.originalSize).toBe(png.length);
    expect(driveRows).toHaveLength(1);
  });

  it('returns 413 and writes nothing when an entry image exceeds the attachment limit', async () => {
    const png = await pngLargerThan(GROUP_ATTACHMENT_MAX_FILE_BYTES);

    try {
      await post(png, { purpose: 'entry' });
      throw new Error('expected size rejection');
    } catch (error) {
      if (error instanceof Error && error.message === 'expected size rejection') {
        throw error;
      }
      const httpError = error as HttpException;
      expect(httpError.getStatus()).toBe(413);
    }
    await expect(readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)))).rejects.toThrow();
    expect(driveRows).toHaveLength(0);
  });

  it('returns 413 and writes nothing when a banner exceeds the banner limit', async () => {
    const png = await pngLargerThan(DRIVE_MAX_FILE_BYTES);
    expect(png.length).toBeLessThanOrEqual(GROUP_ATTACHMENT_MAX_FILE_BYTES);

    try {
      await post(png, { purpose: 'banner' });
      throw new Error('expected size rejection');
    } catch (error) {
      if (error instanceof Error && error.message === 'expected size rejection') {
        throw error;
      }
      const httpError = error as HttpException;
      expect(httpError.getStatus()).toBe(413);
    }
    await expect(readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)))).rejects.toThrow();
    expect(driveRows).toHaveLength(0);
  });

  it('rejects an entry upload whose bytes are not a supported image', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
    await expect(post(svg, { purpose: 'entry' }, 'diagram.png')).rejects.toBeInstanceOf(HttpException);
    await expect(readdir(join(storageRoot, 'drive', String(ORGANIZATION_ID)))).rejects.toThrow();
  });

  it('returns 403 inside the JSON body when the session has no organization', async () => {
    sessionOrganizationId = null;
    const body = await post(Buffer.from('no-org'), { purpose: 'banner' });
    expect(body.statusCode).toBe(403);
    expect(body.driveRef).toBe('');
    await expect(readdir(join(storageRoot, 'drive'))).rejects.toThrow();
  });

  it('returns storage usage for a lecturer or administrator of the session organization', async () => {
    await writeRawObject(ORGANIZATION_ID, randomUUID(), Buffer.alloc(25, 1));
    const lecturerUsage = await service.getStorageUsage({} as Request);
    expect(lecturerUsage).toMatchObject({
      quotaBytes,
      usedBytes: 25,
      availableBytes: quotaBytes - 25,
      maxFileSizeBytes: DRIVE_MAX_FILE_BYTES,
      entryImageMaxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
      entryImageMaxDimension: ENTRY_IMAGE_MAX_DIMENSION,
    });

    isLecturer = false;
    isAdministrator = true;
    const adminUsage = await service.getStorageUsage({} as Request);
    expect(adminUsage.usedBytes).toBe(25);

    isAdministrator = false;
    await expect(service.getStorageUsage({} as Request)).rejects.toBeInstanceOf(ForbiddenException);

    sessionOrganizationId = null;
    isLecturer = true;
    await expect(service.getStorageUsage({} as Request)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('saves groupId on an entry image and returns the unified group usage', async () => {
    const png = await noisyPng(80, 60);
    const stored = await post(png, { purpose: 'entry', groupId: PUBLIC_GROUP_ID });
    expect(driveRows).toEqual([
      expect.objectContaining({
        ref: stored.driveRef,
        groupId: INTERNAL_GROUP_ID,
        organizationId: ORGANIZATION_ID,
      }),
    ]);
    const groupUsage = await service.getStorageUsage({} as Request, String(PUBLIC_GROUP_ID));
    expect(groupUsage).toMatchObject({
      quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
      usedBytes: stored.size,
      maxFileSizeBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
      entryImageMaxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
    });
  });

  it('rejects an entry image that would exceed the group quota', async () => {
    driveRows.push({ groupId: INTERNAL_GROUP_ID, size: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES, organizationId: ORGANIZATION_ID });
    const png = await noisyPng(32, 32);
    await expect(post(png, { purpose: 'entry', groupId: PUBLIC_GROUP_ID })).rejects.toMatchObject({
      response: { code: GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE },
    });
  });

  function objectPath(ref: string): string {
    return join(storageRoot, 'drive', String(ORGANIZATION_ID), ref);
  }

  async function writeRawObject(organizationId: number, ref: string, bytes: Buffer): Promise<void> {
    const directory = join(storageRoot, 'drive', String(organizationId));
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, ref), bytes);
  }

  function post(
    bytes: Buffer,
    drive: Record<string, unknown>,
    originalname = 'upload.png',
  ): Promise<{
    statusCode: number;
    driveRef: string;
    size: number;
    mimeType?: string;
    originalSize?: number;
    width?: number | null;
    height?: number | null;
  }> {
    return service.handleDrive({
      req: {} as Request,
      jsonField: JSON.stringify({
        drive: { method: 'post', driveRef: '', size: bytes.length, ...drive },
      }),
      bannerFile: {
        fieldname: 'banner',
        originalname,
        encoding: '7bit',
        mimetype: 'image/png',
        size: bytes.length,
        buffer: bytes,
        stream: undefined as never,
        destination: '',
        filename: originalname,
        path: '',
      },
    });
  }
});

async function noisyPng(width: number, height: number): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let index = 0; index < width * height; index += 1) {
    raw[index * 3] = index % 256;
    raw[index * 3 + 1] = (index * 5) % 256;
    raw[index * 3 + 2] = (index * 11) % 256;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer();
}

const SIZE_PROBE_STEP_PX = 200;
const SIZE_PROBE_MAX_EDGE_PX = 4000;
const SIZE_PROBE_START_EDGE_PX = 800;

async function pngLargerThan(minBytes: number): Promise<Buffer> {
  for (let edge = SIZE_PROBE_START_EDGE_PX; edge <= SIZE_PROBE_MAX_EDGE_PX; edge += SIZE_PROBE_STEP_PX) {
    const png = await noisyPng(edge, edge);
    if (png.length > minBytes) {
      return png;
    }
  }
  throw new Error(`Could not build a PNG larger than ${minBytes} bytes`);
}
