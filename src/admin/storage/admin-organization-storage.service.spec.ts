import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ForbiddenException, HttpException, NotFoundException, BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { AdminAccessService } from '../admin-access.service';
import {
  ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES,
  SERVER_TOTAL_STORAGE_POOL_BYTES,
} from '../../constants/organization-storage-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
} from '../../constants/role-name-constants';
import { ORGANIZATION_LOG_KIND_FILE_REMOVED } from '../../constants/organization-log-constants';
import { STORAGE_FILE_IN_USE_CODE } from '../../constants/organization-storage-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { DriveEntity } from '../../database/entities/drive.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { OrganizationEntity } from '../../database/entities/organization.entity';
import { OrganizationLogEntity } from '../../database/entities/organization-log.entity';
import { PostEntity } from '../../database/entities/post.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { OrganizationStorageUsageService } from '../../drive/organization-storage-usage.service';
import { OrganizationLogService } from '../../organization-log/organization-log.service';
import { AdminOrganizationStorageService } from './admin-organization-storage.service';

describe('AdminOrganizationStorageService', () => {
  let service: AdminOrganizationStorageService;
  let adminAccessService: { resolveAccountDeletionActor: jest.Mock };
  let organizationRepository: { findOne: jest.Mock };
  let accountRepository: { find: jest.Mock };
  let userRepository: { find: jest.Mock };
  let groupRepository: { find: jest.Mock };
  let driveRepository: { find: jest.Mock; findOne: jest.Mock; delete: jest.Mock };
  let organizationLogRepository: { find: jest.Mock };
  let organizationLogService: { record: jest.Mock };
  let postRepository: { query: jest.Mock };
  let usageService: OrganizationStorageUsageService;
  let storageRoot: string;
  let previousStorageRoot: string | undefined;

  const mockReq = {} as Request;
  const mockOrg: OrganizationEntity = {
    id: 1,
    name: 'Wydział Matematyki i Informatyki',
    domain: 'wmi.amu.edu.pl',
    loginMethod: 'saml',
    contactEmail: 'contact@wmi.amu.edu.pl',
    contactPhone: '+48 61 829 0000',
    entityId: null,
    metadataUrl: null,
    ssoLoginUrl: null,
    ssoLogoutUrl: null,
    certificateId: null,
    representativeFullName: 'Jan Kowalski',
    representativeEmail: 'jan@wmi.amu.edu.pl',
    representativePhone: '+48 61 829 0001',
    addressTown: 'Poznań',
    addressStreet: 'ul. Uniwersytetu Poznańskiego',
    addressBuilding: '4',
    addressPostalCode: '61-614',
    addressCountry: 'pl',
    isActive: true,
    accountLimit: 200,
    storageQuotaBytes: 104857600,
    templateAutoDeleteEnabled: false,
    templateAutoDeleteAfterDays: 30,
    createdAt: new Date('2026-10-01T12:00:00.000Z'),
    updatedAt: new Date('2026-10-01T12:00:00.000Z'),
  };

  beforeEach(async () => {
    previousStorageRoot = process.env.DRIVE_STORAGE_ROOT;
    storageRoot = await mkdtemp(join(tmpdir(), 'maq-admin-storage-'));
    process.env.DRIVE_STORAGE_ROOT = storageRoot;
    adminAccessService = {
      resolveAccountDeletionActor: jest.fn().mockResolvedValue({ userId: 1, isSuperAdmin: true }),
    };
    organizationRepository = {
      findOne: jest.fn().mockResolvedValue(mockOrg),
    };
    accountRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    userRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    groupRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    driveRepository = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    organizationLogRepository = {
      find: jest.fn().mockResolvedValue([]),
    };
    organizationLogService = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    postRepository = {
      query: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminOrganizationStorageService,
        OrganizationStorageUsageService,
        { provide: AdminAccessService, useValue: adminAccessService },
        { provide: OrganizationLogService, useValue: organizationLogService },
        { provide: getRepositoryToken(OrganizationEntity), useValue: organizationRepository },
        { provide: getRepositoryToken(AccountEntity), useValue: accountRepository },
        { provide: getRepositoryToken(UserEntity), useValue: userRepository },
        { provide: getRepositoryToken(GroupEntity), useValue: groupRepository },
        { provide: getRepositoryToken(DriveEntity), useValue: driveRepository },
        { provide: getRepositoryToken(OrganizationLogEntity), useValue: organizationLogRepository },
        { provide: getRepositoryToken(PostEntity), useValue: postRepository },
      ],
    }).compile();

    service = module.get(AdminOrganizationStorageService);
    usageService = module.get(OrganizationStorageUsageService);
  });

  afterEach(async () => {
    if (previousStorageRoot === undefined) {
      delete process.env.DRIVE_STORAGE_ROOT;
    } else {
      process.env.DRIVE_STORAGE_ROOT = previousStorageRoot;
    }
    await rm(storageRoot, { recursive: true, force: true });
  });

  describe('getOrganizationDashboard', () => {
    it('throws NotFoundException when organization is missing', async () => {
      organizationRepository.findOne.mockResolvedValue(null);

      await expect(service.getOrganizationDashboard(mockReq, 999)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws BadRequestException when organization is inactive', async () => {
      organizationRepository.findOne.mockResolvedValue({ ...mockOrg, isActive: false });

      await expect(service.getOrganizationDashboard(mockReq, 1)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('returns structured dashboard metrics with account, group and storage counts', async () => {
      accountRepository.find.mockResolvedValue([
        { id: 10, userId: 101, organizationId: 1, role: STUDENT_ROLE_NAME },
        { id: 11, userId: 102, organizationId: 1, role: STUDENT_ROLE_NAME },
        { id: 12, userId: 103, organizationId: 1, role: LECTURER_ROLE_NAME },
        { id: 13, userId: 104, organizationId: 1, role: ADMINISTRATOR_ROLE_NAME },
      ]);

      groupRepository.find.mockResolvedValue([
        { id: 1, imageRef: '3fa85f64-5717-4562-b3fc-2c963f66afa6' },
        { id: 2, imageRef: null },
      ]);

      driveRepository.find.mockResolvedValue([
        {
          id: 1,
          ref: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
          size: 2097152, // 2 MiB
          mimeType: 'image/png',
          createdAt: new Date('2026-11-10T12:00:00.000Z'),
          organizationId: 1,
        },
      ]);

      organizationLogRepository.find.mockResolvedValue([
        {
          id: 5,
          occurredAt: new Date('2026-11-15T10:00:00.000Z'),
          category: 'organization',
          kind: 'file_stored',
          actorName: 'Lecturer User',
          fileName: 'banner.png',
          fileSizeBytes: 2097152,
          groupName: 'Matematyka',
        },
      ]);

      const result = await service.getOrganizationDashboard(mockReq, 1);

      expect(adminAccessService.resolveAccountDeletionActor).toHaveBeenCalledWith(mockReq, 1);
      expect(result.organization.name).toBe('Wydział Matematyki i Informatyki');
      expect(result.summary.accounts.total).toBe(4);
      expect(result.summary.accounts.students).toBe(2);
      expect(result.summary.accounts.lecturers).toBe(1);
      expect(result.summary.accounts.administrators).toBe(1);
      expect(result.summary.groups.total).toBe(2);
      expect(result.summary.groups.withBanner).toBe(1);
      expect(result.summary.storage.quotaBytes).toBe(ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES);
      expect(result.summary.storage.serverTotalPoolBytes).toBe(SERVER_TOTAL_STORAGE_POOL_BYTES);
      expect(result.summary.storage.folderPath).toBe('storage/drive/1');
      expect(result.summary.recentActivity).toHaveLength(1);
      expect(result.summary.recentActivity[0].kind).toBe('file_stored');
    });
  });

  describe('getOrganizationStorage', () => {
    it('returns storage inventory mapped to group and lecturer metadata', async () => {
      accountRepository.find.mockResolvedValue([
        { id: 20, userId: 201, organizationId: 1, role: LECTURER_ROLE_NAME },
      ]);
      userRepository.find.mockResolvedValue([
        { id: 201, name: 'Anna', surname: 'Nowak', email: 'anna@amu.edu.pl', nickname: 'anowak' },
      ]);
      driveRepository.find.mockResolvedValue([
        {
          id: 1,
          ref: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
          size: 1048576, // 1 MiB
          mimeType: 'image/jpeg',
          createdAt: new Date('2026-11-12T14:00:00.000Z'),
          organizationId: 1,
        },
      ]);
      groupRepository.find.mockResolvedValue([
        {
          id: 5,
          name: 'Geometria Analityczna',
          subjectName: 'Matematyka',
          teacherAccountId: 20,
          imageRef: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
        },
      ]);

      const result = await service.getOrganizationStorage(mockReq, 1);

      expect(result.organizationId).toBe(1);
      expect(result.quotaBytes).toBe(ORGANIZATION_DEFAULT_STORAGE_QUOTA_BYTES);
      expect(result.usedBytes).toBe(1048576);
      expect(result.files).toHaveLength(1);
      expect(result.files[0].groupName).toBe('Geometria Analityczna');
      expect(result.files[0].lecturerName).toBe('Anna Nowak');
      expect(result.files[0].lecturerEmail).toBe('anna@amu.edu.pl');
      expect(result.files[0].downloadUrl).toBe(
        '/api/drive/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d?organizationId=1',
      );
      expect(result.files[0].usedAsBanner).toBe(true);
      expect(result.files[0].usedInEntries).toBe(0);
    });

    it('counts entry references for the first 500 files in one grouped query', async () => {
      const listedRef = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
      postRepository.query.mockResolvedValue([{ ref: listedRef, count: 2 }]);
      driveRepository.find.mockResolvedValue([
        {
          id: 1,
          ref: listedRef,
          size: 10,
          mimeType: 'image/png',
          createdAt: new Date('2026-11-12T14:00:00.000Z'),
          organizationId: 1,
        },
      ]);

      const result = await service.getOrganizationStorage(mockReq, 1);

      expect(result.files[0].usedInEntries).toBe(2);
      expect(postRepository.query).toHaveBeenCalledTimes(1);
      const sql = String(postRepository.query.mock.calls[0][0]);
      expect(sql).toContain('GROUP BY needle.ref');
      expect(postRepository.query.mock.calls[0][1][0]).toEqual([listedRef]);
    });

    it('omits usedInEntries past the first 500 files', async () => {
      driveRepository.find.mockResolvedValue(Array.from({ length: 501 }, (_unused, index) => ({
        id: index + 1,
        ref: `00000000-0000-4000-8000-${index.toString(16).padStart(12, '0')}`,
        size: 10,
        mimeType: 'image/png',
        createdAt: new Date(Date.UTC(2026, 0, 1) + index * 1000),
        organizationId: 1,
      })));

      const result = await service.getOrganizationStorage(mockReq, 1);
      const counted = result.files.filter((file) => file.usedInEntries !== undefined);

      expect(result.files).toHaveLength(501);
      expect(counted).toHaveLength(500);
      expect(result.files[500].usedInEntries).toBeUndefined();
      expect(postRepository.query.mock.calls[0][1][0]).toHaveLength(500);
    });
  });

  describe('deleteOrganizationFile', () => {
    const ref = '3fa85f64-5717-4562-b3fc-2c963f66afa6';

    async function writeOwnedFile(bytes: Buffer): Promise<string> {
      const directory = join(storageRoot, 'drive', '1');
      await mkdir(directory, { recursive: true });
      const absolutePath = join(directory, ref);
      await writeFile(absolutePath, bytes);
      driveRepository.findOne.mockResolvedValue({
        ref,
        organizationId: 1,
        size: bytes.length,
        mimeType: 'image/png',
      });
      return absolutePath;
    }

    it('releases quota, writes a log entry, and a second delete is a no-op', async () => {
      const bytes = Buffer.alloc(128, 7);
      bytes[0] = 0x89;
      bytes[1] = 0x50;
      bytes[2] = 0x4e;
      bytes[3] = 0x47;
      const absolutePath = await writeOwnedFile(bytes);
      driveRepository.delete.mockImplementation(async () => {
        driveRepository.findOne.mockResolvedValue(null);
        return { affected: 1 };
      });

      const before = await usageService.getUsage(1, { syncLegacyCopies: false });
      expect(before.usedBytes).toBe(bytes.length);

      const deleted = await service.deleteOrganizationFile(mockReq, 1, ref, false);
      expect(deleted.releasedBytes).toBe(bytes.length);
      expect(deleted.usage.usedBytes).toBe(0);
      expect(deleted.usage.quotaBytes).toBe(mockOrg.storageQuotaBytes);
      await expect(readFile(absolutePath)).rejects.toThrow();
      expect(organizationLogService.record).toHaveBeenCalledWith(expect.objectContaining({
        organizationId: 1,
        kind: ORGANIZATION_LOG_KIND_FILE_REMOVED,
        actorUserId: 1,
        fileName: ref,
        fileSizeBytes: bytes.length,
        fileKind: 'image',
      }));

      const again = await service.deleteOrganizationFile(mockReq, 1, ref, false);
      expect(again.releasedBytes).toBe(0);
      expect(again.usage.usedBytes).toBe(0);
      expect(organizationLogService.record).toHaveBeenCalledTimes(1);
    });

    it('returns 404 for a file owned by another organization and leaves that file in place', async () => {
      const foreignDirectory = join(storageRoot, 'drive', '2');
      await mkdir(foreignDirectory, { recursive: true });
      const foreignPath = join(foreignDirectory, ref);
      await writeFile(foreignPath, Buffer.from('foreign-bytes'));
      driveRepository.findOne.mockResolvedValue({
        ref,
        organizationId: 2,
        size: 13,
        mimeType: 'image/png',
      });

      await expect(service.deleteOrganizationFile(mockReq, 1, ref, false)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(await readFile(foreignPath)).toEqual(Buffer.from('foreign-bytes'));
      expect(driveRepository.delete).not.toHaveBeenCalled();
      expect(organizationLogService.record).not.toHaveBeenCalled();
    });

    it('returns 409 while a group banner uses the file, and force deletes it', async () => {
      const bytes = Buffer.from('banner-bytes');
      const absolutePath = await writeOwnedFile(bytes);
      accountRepository.find.mockResolvedValue([
        { id: 20, userId: 201, organizationId: 1, role: LECTURER_ROLE_NAME },
      ]);
      groupRepository.find.mockResolvedValue([
        { id: 5, name: 'Algebra', imageRef: ref, teacherAccountId: 20 },
      ]);

      await expect(service.deleteOrganizationFile(mockReq, 1, ref, false)).rejects.toBeInstanceOf(
        HttpException,
      );
      try {
        await service.deleteOrganizationFile(mockReq, 1, ref, false);
      } catch (error) {
        const httpError = error as HttpException;
        expect(httpError.getStatus()).toBe(409);
        expect(httpError.getResponse()).toEqual({
          code: STORAGE_FILE_IN_USE_CODE,
          groups: [{ id: 5, name: 'Algebra' }],
        });
      }
      expect(await readFile(absolutePath)).toEqual(bytes);
      expect(organizationLogService.record).not.toHaveBeenCalled();

      const forced = await service.deleteOrganizationFile(mockReq, 1, ref, true);
      expect(forced.releasedBytes).toBe(bytes.length);
      await expect(readFile(absolutePath)).rejects.toThrow();
      expect(organizationLogService.record).toHaveBeenCalledTimes(1);
    });

    it('does not block deletion when entries reference the file', async () => {
      postRepository.query.mockResolvedValue([{ ref, count: 4 }]);
      const absolutePath = await writeOwnedFile(Buffer.from('entry-image'));

      const deleted = await service.deleteOrganizationFile(mockReq, 1, ref, false);

      expect(deleted.releasedBytes).toBe(Buffer.from('entry-image').length);
      await expect(readFile(absolutePath)).rejects.toThrow();
    });

    it('rejects a lecturer with 403 and does not delete the file', async () => {
      const absolutePath = await writeOwnedFile(Buffer.from('keep-me'));
      adminAccessService.resolveAccountDeletionActor.mockRejectedValue(
        new ForbiddenException('Not authorized'),
      );

      await expect(service.deleteOrganizationFile(mockReq, 1, ref, false)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(await readFile(absolutePath)).toEqual(Buffer.from('keep-me'));
      expect(driveRepository.delete).not.toHaveBeenCalled();
    });

    it('treats a lecturer session as forbidden for this organization', async () => {
      const access = new AdminAccessService(
        {
          resolveSubjectFromRequest: jest.fn().mockResolvedValue({
            userId: 4,
            organizationId: 1,
            activeRole: 'lecturer',
          }),
        } as never,
        {
          userHasRole: jest.fn(async (_userId: number, role: string) => role === LECTURER_ROLE_NAME),
          userHasRoleInOrganization: jest.fn(async () => false),
        } as never,
      );

      await expect(access.resolveAccountDeletionActor(mockReq, 1)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('deletes a legacy banner that exists only outside the organization folder', async () => {
      const legacyDirectory = join(storageRoot, 'drive', '1');
      await mkdir(legacyDirectory, { recursive: true });
      const legacyPath = join(legacyDirectory, ref);
      const bytes = Buffer.from('legacy-banner');
      await writeFile(legacyPath, bytes);
      driveRepository.findOne.mockResolvedValue({
        ref,
        organizationId: 4,
        size: bytes.length,
        mimeType: 'application/octet-stream',
      });

      const deleted = await service.deleteOrganizationFile(mockReq, 4, ref, false);

      expect(deleted.releasedBytes).toBe(bytes.length);
      await expect(readFile(legacyPath)).rejects.toThrow();
      expect(driveRepository.delete).toHaveBeenCalledWith({ ref, organizationId: 4 });
    });
  });
});
