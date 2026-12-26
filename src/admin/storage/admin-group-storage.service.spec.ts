import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';

import { GROUP_ATTACHMENT_GROUP_QUOTA_BYTES } from '../../constants/group-attachment-constants';
import { AdminGroupStorageService } from './admin-group-storage.service';

const ORGANIZATION_ID = 7;
const OTHER_ORGANIZATION_ID = 8;
const GROUP_ID = 12;
const ATTACHMENT_ID = '3f0c0c0c-0000-4000-8000-000000000001';

describe('AdminGroupStorageService', () => {
  let service: AdminGroupStorageService;
  let subject: { userId: number; activeRole: string | null; organizationId: number | null; sessionId: number } | null;
  let groupOrgId: number | null;
  let attachments: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
    uploaderUserId: number | null;
  }>;
  let attachmentsService: {
    listRowsForGroup: jest.Mock;
    removeAttachment: jest.Mock;
    removeAllForGroup: jest.Mock;
    logRemoval: jest.Mock;
  };

  beforeEach(() => {
    subject = { userId: 1, activeRole: 'administrator', organizationId: ORGANIZATION_ID, sessionId: 1 };
    groupOrgId = ORGANIZATION_ID;
    attachments = [
      {
        id: ATTACHMENT_ID,
        originalFilename: 'Sylabus.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 100,
        createdAt: new Date('2026-12-25T18:00:00.000Z'),
        uploaderUserId: 7,
      },
    ];
    attachmentsService = {
      listRowsForGroup: jest.fn(async () => attachments),
      removeAttachment: jest.fn(async () => {
        const releasedBytes = attachments[0]?.sizeBytes ?? 0;
        attachments = [];
        return { releasedBytes, usedBytes: 0, originalFilename: releasedBytes > 0 ? 'Sylabus.pdf' : null };
      }),
      removeAllForGroup: jest.fn(async () => {
        const releasedBytes = attachments.reduce((sum, row) => sum + row.sizeBytes, 0);
        const deletedCount = attachments.length;
        attachments = [];
        return { deletedCount, releasedBytes, files: [] };
      }),
      logRemoval: jest.fn(async () => undefined),
    };
    service = new AdminGroupStorageService(
      { resolveSubjectFromRequest: jest.fn(async () => subject) } as never,
      {
        isSuper: (value: { activeRole: string | null }) => value.activeRole === 'super',
        isOrgAdmin: (value: { activeRole: string | null; organizationId: number | null }, organizationId: number) => (
          value.activeRole === 'administrator' && value.organizationId === organizationId
        ),
        groupOrganizationId: jest.fn(async () => groupOrgId),
      } as never,
      {
        getUsage: jest.fn(async () => ({
          quotaBytes: 104857600,
          usedBytes: 100,
          availableBytes: 104857500,
          usagePercent: 0,
          fileCount: 0,
        })),
      } as never,
      attachmentsService as never,
      {
        getUsage: jest.fn(async () => ({
          usedBytes: attachments.reduce((sum, row) => sum + row.sizeBytes, 0),
          quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
          availableBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
          usagePercent: 0,
          maxFileBytes: 10485760,
        })),
      } as never,
      { findOne: jest.fn(async () => ({ id: ORGANIZATION_ID })) } as never,
      {
        find: jest.fn(async () => [{ id: 4, userId: 9, organizationId: ORGANIZATION_ID, role: 'lecturer' }]),
        findOne: jest.fn(async () => ({ id: 4, userId: 9 })),
      } as never,
      {
        find: jest.fn(async () => [{ id: 9, name: 'Anna', surname: 'Nowak' }, { id: 7, name: 'Jan', surname: 'Kowalski' }]),
        findOne: jest.fn(async () => ({ id: 9, name: 'Anna', surname: 'Nowak' })),
      } as never,
      {
        find: jest.fn(async () => [{ id: GROUP_ID, name: 'efef', teacherAccountId: 4 }]),
        findOne: jest.fn(async () => ({ id: GROUP_ID, name: 'efef', teacherAccountId: 4 })),
      } as never,
    );
  });

  it('lists per-group attachment totals for the organization admin', async () => {
    const result = await service.listOrganizationGroups({} as Request, ORGANIZATION_ID);
    expect(result.organization).toEqual({ quotaBytes: 104857600, usedBytes: 100 });
    expect(result.groups).toEqual([
      {
        groupId: GROUP_ID,
        name: 'efef',
        lecturerName: 'Anna Nowak',
        attachmentBytes: 100,
        attachmentCount: 1,
        groupQuotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
      },
    ]);
  });

  it('counts group entry images in the per-group used bytes', async () => {
    const groupStorageUsage = {
      getUsage: jest.fn(async () => ({
        usedBytes: 150,
        quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
        availableBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES - 150,
        usagePercent: 0,
        maxFileBytes: 10485760,
      })),
    };
    service = new AdminGroupStorageService(
      { resolveSubjectFromRequest: jest.fn(async () => subject) } as never,
      {
        isSuper: (value: { activeRole: string | null }) => value.activeRole === 'super',
        isOrgAdmin: (value: { activeRole: string | null; organizationId: number | null }, organizationId: number) => (
          value.activeRole === 'administrator' && value.organizationId === organizationId
        ),
        groupOrganizationId: jest.fn(async () => groupOrgId),
      } as never,
      {
        getUsage: jest.fn(async () => ({
          quotaBytes: 104857600,
          usedBytes: 150,
          availableBytes: 104857450,
          usagePercent: 0,
          fileCount: 0,
        })),
      } as never,
      attachmentsService as never,
      groupStorageUsage as never,
      { findOne: jest.fn(async () => ({ id: ORGANIZATION_ID })) } as never,
      {
        find: jest.fn(async () => [{ id: 4, userId: 9, organizationId: ORGANIZATION_ID, role: 'lecturer' }]),
        findOne: jest.fn(async () => ({ id: 4, userId: 9 })),
      } as never,
      {
        find: jest.fn(async () => [{ id: 9, name: 'Anna', surname: 'Nowak' }, { id: 7, name: 'Jan', surname: 'Kowalski' }]),
        findOne: jest.fn(async () => ({ id: 9, name: 'Anna', surname: 'Nowak' })),
      } as never,
      {
        find: jest.fn(async () => [{ id: GROUP_ID, name: 'efef', teacherAccountId: 4 }]),
        findOne: jest.fn(async () => ({ id: GROUP_ID, name: 'efef', teacherAccountId: 4 })),
      } as never,
    );
    const result = await service.listOrganizationGroups({} as Request, ORGANIZATION_ID);
    expect(result.groups[0]?.attachmentBytes).toBe(150);
  });

  it('returns group files with uploader names', async () => {
    const result = await service.getGroupStorage({} as Request, ORGANIZATION_ID, GROUP_ID);
    expect(result.files[0]).toMatchObject({
      id: ATTACHMENT_ID,
      originalFilename: 'Sylabus.pdf',
      uploaderName: 'Jan Kowalski',
    });
  });

  it('deletes one file and is idempotent', async () => {
    const first = await service.deleteGroupFile({} as Request, ORGANIZATION_ID, GROUP_ID, ATTACHMENT_ID);
    expect(first).toEqual({ releasedBytes: 100, usedBytes: 0 });
    const second = await service.deleteGroupFile({} as Request, ORGANIZATION_ID, GROUP_ID, ATTACHMENT_ID);
    expect(second).toEqual({ releasedBytes: 0, usedBytes: 0 });
  });

  it('bulk-cleans a group', async () => {
    const result = await service.cleanGroupStorage({} as Request, ORGANIZATION_ID, GROUP_ID);
    expect(result).toEqual({ deletedCount: 1, releasedBytes: 100 });
  });

  it('returns 404 when the group is not in the organization', async () => {
    groupOrgId = OTHER_ORGANIZATION_ID;
    await expect(
      service.getGroupStorage({} as Request, ORGANIZATION_ID, GROUP_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('denies an admin of another organization', async () => {
    subject = { userId: 2, activeRole: 'administrator', organizationId: OTHER_ORGANIZATION_ID, sessionId: 2 };
    await expect(
      service.listOrganizationGroups({} as Request, ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies admin rights when activeRole is student', async () => {
    subject = { userId: 1, activeRole: 'student', organizationId: ORGANIZATION_ID, sessionId: 1 };
    await expect(
      service.listOrganizationGroups({} as Request, ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies a missing session', async () => {
    subject = null;
    await expect(
      service.listOrganizationGroups({} as Request, ORGANIZATION_ID),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows super on any organization', async () => {
    subject = { userId: 3, activeRole: 'super', organizationId: OTHER_ORGANIZATION_ID, sessionId: 3 };
    await expect(service.listOrganizationGroups({} as Request, ORGANIZATION_ID)).resolves.toMatchObject({
      groups: [{ groupId: GROUP_ID }],
    });
  });
});
