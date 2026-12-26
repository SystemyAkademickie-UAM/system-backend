import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import {
  GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE,
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
  GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE,
} from '../constants/group-attachment-constants';
import {
  ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES,
  STORAGE_QUOTA_EXCEEDED_CODE,
} from '../constants/organization-storage-constants';
import { GroupStorageUsageService } from '../drive/group-storage-usage.service';
import { OrganizationStorageUsageService } from '../drive/organization-storage-usage.service';
import { resolveGroupAttachmentPath } from './group-attachment-path';
import { GroupAttachmentsService } from './group-attachments-service';

const ORGANIZATION_ID = 7;
const GROUP_ID = 12;
const USER_ID = 3;
const PDF_BYTES = Buffer.from('%PDF-1.4\n%EOF\n');
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

describe('GroupAttachmentsService', () => {
  let storageRoot: string;
  let previousStorageRoot: string | undefined;
  let rows: Array<Record<string, unknown>>;
  let saveError: Error | null;
  let quotaBytes: number;
  let service: GroupAttachmentsService;
  let usage: OrganizationStorageUsageService;
  let driveRows: Array<Record<string, unknown>>;
  let sessionSubject: { userId: number; activeRole: string; organizationId: number; sessionId: number } | null;
  let groupAccessPolicy: {
    assertCanManageGroup: jest.Mock;
    assertCanReadGroup: jest.Mock;
    groupOrganizationId: jest.Mock;
  };

  beforeEach(async () => {
    previousStorageRoot = process.env.DRIVE_STORAGE_ROOT;
    storageRoot = await mkdtemp(join(tmpdir(), 'maq-attachments-'));
    process.env.DRIVE_STORAGE_ROOT = storageRoot;
    rows = [];
    driveRows = [];
    saveError = null;
    quotaBytes = ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES;
    sessionSubject = { userId: USER_ID, activeRole: 'lecturer', organizationId: ORGANIZATION_ID, sessionId: 1 };
    groupAccessPolicy = {
      assertCanManageGroup: jest.fn(async () => 1),
      assertCanReadGroup: jest.fn(async () => undefined),
      groupOrganizationId: jest.fn(async () => ORGANIZATION_ID),
    };
    const organizationRepository = {
      findOne: jest.fn(async () => ({ id: ORGANIZATION_ID, storageQuotaBytes: quotaBytes })),
    };
    const attachmentRepository = {
      find: jest.fn(async ({ where }: { where: { groupId?: number; organizationId?: number } }) => (
        rows.filter((row) => (
          (where.groupId === undefined || row['groupId'] === where.groupId)
          && (where.organizationId === undefined || row['organizationId'] === where.organizationId)
        ))
      )),
      findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) => (
        rows.find((row) => Object.entries(where).every(([key, value]) => row[key] === value)) ?? null
      )),
      save: jest.fn(async (row: Record<string, unknown>) => {
        if (saveError) {
          throw saveError;
        }
        rows.push(row);
        return row;
      }),
      delete: jest.fn(async ({ id }: { id: string }) => {
        rows = rows.filter((row) => row['id'] !== id);
        return { affected: 1 };
      }),
      createQueryBuilder: jest.fn(() => {
        const filters: { groupId?: number; organizationId?: number } = {};
        const builder = {
          select: () => builder,
          where: (_sql: string, params: { groupId?: number; organizationId?: number }) => {
            filters.groupId = params.groupId;
            filters.organizationId = params.organizationId;
            return builder;
          },
          getRawOne: async () => {
            const total = rows
              .filter((row) => (
                (filters.groupId === undefined || row['groupId'] === filters.groupId)
                && (filters.organizationId === undefined || row['organizationId'] === filters.organizationId)
              ))
              .reduce((sum, row) => sum + Number(row['sizeBytes']), 0);
            return { total };
          },
        };
        return builder;
      }),
    };
    usage = new OrganizationStorageUsageService(
      organizationRepository as never,
      { find: jest.fn(async () => []) } as never,
      { find: jest.fn(async () => []) } as never,
      { find: jest.fn(async () => []) } as never,
      attachmentRepository as never,
    );
    const driveRepository = {
      createQueryBuilder: jest.fn(() => {
        const filters: { groupId?: number } = {};
        const builder = {
          select: () => builder,
          where: (_sql: string, params: { groupId?: number }) => {
            filters.groupId = params.groupId;
            return builder;
          },
          getRawOne: async () => {
            const total = driveRows
              .filter((row) => filters.groupId === undefined || row['groupId'] === filters.groupId)
              .reduce((sum, row) => sum + Number(row['size']), 0);
            return { total };
          },
        };
        return builder;
      }),
    };
    service = new GroupAttachmentsService(
      { resolveSubjectFromRequest: jest.fn(async () => sessionSubject) } as never,
      groupAccessPolicy as never,
      usage,
      { recordForGroup: jest.fn(async () => undefined) } as never,
      attachmentRepository as never,
      new GroupStorageUsageService(attachmentRepository as never, driveRepository as never),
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

  function uploadFile(bytes: Buffer, originalname: string): Express.Multer.File {
    return { buffer: bytes, originalname, size: bytes.length } as Express.Multer.File;
  }

  it('stores an allowed PDF and returns a markdown snippet', async () => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'Sylabus.pdf'));
    expect(stored.originalFilename).toBe('Sylabus.pdf');
    expect(stored.mimeType).toBe('application/pdf');
    expect(stored.groupId).toBe(GROUP_ID + GROUP_RESPONSE_GROUP_ID_OFFSET);
    expect(stored.url).toBe(`/attachments/${stored.id}`);
    expect(stored.markdown).toBe(`[Sylabus.pdf](/attachments/${stored.id})`);
    const diskPath = resolveGroupAttachmentPath(ORGANIZATION_ID, GROUP_ID, String(rows[0]?.['storedKey']));
    expect(existsSync(diskPath)).toBe(true);
  });

  it('keeps a Cyrillic original filename in storage and markdown', async () => {
    const originalFilename = 'Знімок екрана 2026-12-08 о 16.13.43.pdf';
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, originalFilename));
    expect(stored.originalFilename).toBe(originalFilename);
    expect(stored.markdown).toBe(`[${originalFilename}](/attachments/${stored.id})`);
  });

  it('rejects SVG and stores nothing', async () => {
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(SVG_BYTES, 'icon.svg')),
    ).rejects.toMatchObject({
      response: { code: GROUP_ATTACHMENT_UNSUPPORTED_TYPE_CODE },
    });
    expect(rows).toHaveLength(0);
  });

  it('rejects a file over the per-file limit', async () => {
    const oversized = Buffer.alloc(GROUP_ATTACHMENT_MAX_FILE_BYTES + 1, 1);
    oversized.write('%PDF-');
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(oversized, 'big.pdf')),
    ).rejects.toMatchObject({
      response: { code: GROUP_ATTACHMENT_FILE_TOO_LARGE_CODE },
    });
    expect(rows).toHaveLength(0);
  });

  it('rejects an upload that would exceed the group quota', async () => {
    rows.push({
      id: randomUUID(),
      groupId: GROUP_ID,
      organizationId: ORGANIZATION_ID,
      sizeBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
      storedKey: randomUUID(),
    });
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf')),
    ).rejects.toMatchObject({
      response: { code: GROUP_ATTACHMENT_GROUP_QUOTA_EXCEEDED_CODE },
    });
  });

  it('counts attachments toward the organization quota', async () => {
    quotaBytes = PDF_BYTES.length - 1;
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf')),
    ).rejects.toMatchObject({
      response: { code: STORAGE_QUOTA_EXCEEDED_CODE },
    });
    const usageAfter = await usage.getUsage(ORGANIZATION_ID, { syncLegacyCopies: false });
    expect(usageAfter.usedBytes).toBe(0);
  });

  it('includes stored attachments in organization usage', async () => {
    await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    const usageAfter = await usage.getUsage(ORGANIZATION_ID, { syncLegacyCopies: false });
    expect(usageAfter.usedBytes).toBe(PDF_BYTES.length);
  });

  it('deletes the new file when saving the row fails', async () => {
    saveError = new Error('db down');
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf')),
    ).rejects.toThrow('db down');
    const groupDir = join(storageRoot, 'attachments', String(ORGANIZATION_ID), String(GROUP_ID));
    await expect(readdir(groupDir)).resolves.toEqual([]);
  });

  it('returns 404 when the attachment id is unknown', async () => {
    await expect(service.openForDownload({} as Request, randomUUID())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns 404 when the file is missing on disk', async () => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    const diskPath = resolveGroupAttachmentPath(ORGANIZATION_ID, GROUP_ID, String(rows[0]?.['storedKey']));
    await rm(diskPath);
    await expect(service.openForDownload({} as Request, stored.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lists unified group usage including entry images', async () => {
    await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    driveRows.push({ groupId: GROUP_ID, size: 100 });
    const listed = await service.list({} as Request, GROUP_ID);
    expect(listed.usedBytes).toBe(PDF_BYTES.length + 100);
    expect(listed.quotaBytes).toBe(GROUP_ATTACHMENT_GROUP_QUOTA_BYTES);
  });

  it('deletes the row and the file', async () => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    const deleted = await service.deleteForManager({} as Request, stored.id);
    expect(deleted.releasedBytes).toBe(PDF_BYTES.length);
    expect(deleted.usedBytes).toBe(0);
    expect(rows).toHaveLength(0);
  });

  it('refuses manage actions when the policy denies the caller', async () => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    groupAccessPolicy.assertCanManageGroup.mockRejectedValue(new ForbiddenException('Not authorized'));
    await expect(
      service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'extra.pdf')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.list({} as Request, GROUP_ID)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.deleteForManager({} as Request, stored.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses download when the policy denies the caller', async () => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    groupAccessPolicy.assertCanReadGroup.mockRejectedValue(new ForbiddenException('Not authorized'));
    await expect(
      service.openForDownload({} as Request, stored.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses download before lookup when the session is missing', async () => {
    sessionSubject = null;
    await expect(
      service.openForDownload({} as Request, randomUUID()),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each([
    ['owner', true, true],
    ['orgAdmin', true, true],
    ['super', true, true],
    ['enrolled', false, true],
    ['adminAsStudent', false, true],
    ['otherLecturer', false, false],
    ['otherStudent', false, false],
    ['otherOrgAdmin', false, false],
    ['none', false, false],
  ] as const)('applies manage/read rules for %s', async (caller, manage, read) => {
    const stored = await service.upload({} as Request, GROUP_ID, uploadFile(PDF_BYTES, 'notes.pdf'));
    if (caller === 'none') {
      sessionSubject = null;
    }
    if (!manage) {
      groupAccessPolicy.assertCanManageGroup.mockRejectedValue(new ForbiddenException('Not authorized'));
    }
    if (!read) {
      groupAccessPolicy.assertCanReadGroup.mockRejectedValue(new ForbiddenException('Not authorized'));
    }
    const extra = uploadFile(PDF_BYTES, 'extra.pdf');
    if (manage) {
      await expect(service.list({} as Request, GROUP_ID)).resolves.toMatchObject({ fileCount: 1 });
      await expect(service.upload({} as Request, GROUP_ID, extra)).resolves.toMatchObject({
        groupId: GROUP_ID + GROUP_RESPONSE_GROUP_ID_OFFSET,
      });
    } else {
      await expect(service.upload({} as Request, GROUP_ID, extra)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.list({} as Request, GROUP_ID)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(service.deleteForManager({} as Request, stored.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }
    if (read) {
      const opened = await service.openForDownload({} as Request, stored.id);
      expect(opened.mimeType).toBe('application/pdf');
      const chunks: Buffer[] = [];
      for await (const chunk of opened.stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      expect(Buffer.concat(chunks).equals(PDF_BYTES)).toBe(true);
    } else {
      await expect(service.openForDownload({} as Request, stored.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }
    if (manage) {
      await expect(service.deleteForManager({} as Request, stored.id)).resolves.toMatchObject({
        releasedBytes: PDF_BYTES.length,
      });
    }
  });
});
