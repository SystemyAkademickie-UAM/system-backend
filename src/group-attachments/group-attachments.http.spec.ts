import { ForbiddenException, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { GroupAttachmentsController } from './group-attachments-controller';
import { GroupAttachmentsService } from './group-attachments-service';

const INTERNAL_GROUP_ID = 12;
const GROUP_ID = INTERNAL_GROUP_ID + GROUP_RESPONSE_GROUP_ID_OFFSET;
const ATTACHMENT_ID = '3f0c0c0c-0000-4000-8000-000000000001';
const PDF_BYTES = Buffer.from('%PDF-1.4\n%EOF\n');

type Caller =
  | 'owner'
  | 'otherLecturer'
  | 'enrolled'
  | 'otherStudent'
  | 'orgAdmin'
  | 'otherOrgAdmin'
  | 'super'
  | 'adminAsStudent'
  | 'none';

describe('Group attachments HTTP', () => {
  let app: INestApplication;
  let caller: Caller;
  const attachmentsService = {
    upload: jest.fn(),
    list: jest.fn(),
    openForDownload: jest.fn(),
    deleteForManager: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [GroupAttachmentsController],
      providers: [{ provide: GroupAttachmentsService, useValue: attachmentsService }],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    caller = 'owner';
    attachmentsService.upload.mockReset();
    attachmentsService.list.mockReset();
    attachmentsService.openForDownload.mockReset();
    attachmentsService.deleteForManager.mockReset();
    attachmentsService.upload.mockImplementation(async () => {
      assertManage();
      return {
        id: ATTACHMENT_ID,
        groupId: GROUP_ID,
        originalFilename: 'Sylabus.pdf',
        mimeType: 'application/pdf',
        sizeBytes: PDF_BYTES.length,
        createdAt: '2026-12-25T18:00:00.000Z',
        uploaderUserId: 7,
        url: `/attachments/${ATTACHMENT_ID}`,
        markdown: `[Sylabus.pdf](/attachments/${ATTACHMENT_ID})`,
      };
    });
    attachmentsService.list.mockImplementation(async () => {
      assertManage();
      return { items: [], usedBytes: 0, quotaBytes: 1, fileCount: 0, maxFileBytes: 1 };
    });
    attachmentsService.deleteForManager.mockImplementation(async () => {
      assertManage();
      return { releasedBytes: 1, usedBytes: 0 };
    });
    attachmentsService.openForDownload.mockImplementation(async () => {
      assertRead();
      const { Readable } = await import('node:stream');
      return {
        stream: Readable.from(PDF_BYTES),
        mimeType: 'application/pdf',
        sizeBytes: PDF_BYTES.length,
        originalFilename: 'Sylabus łódź.pdf',
      };
    });
  });

  function canManage(): boolean {
    return caller === 'owner' || caller === 'orgAdmin' || caller === 'super';
  }

  function canRead(): boolean {
    return canManage() || caller === 'enrolled' || caller === 'adminAsStudent';
  }

  function assertManage(): void {
    if (!canManage()) {
      throw new ForbiddenException('Not authorized');
    }
  }

  function assertRead(): void {
    if (!canRead()) {
      throw new ForbiddenException('Not authorized');
    }
  }

  it.each([
    ['owner', 201, 200, 200, 200],
    ['orgAdmin', 201, 200, 200, 200],
    ['super', 201, 200, 200, 200],
    ['enrolled', 403, 403, 200, 403],
    ['adminAsStudent', 403, 403, 200, 403],
    ['otherLecturer', 403, 403, 403, 403],
    ['otherStudent', 403, 403, 403, 403],
    ['otherOrgAdmin', 403, 403, 403, 403],
    ['none', 403, 403, 403, 403],
  ] as const)(
    'enforces the matrix for %s',
    async (nextCaller, uploadStatus, listStatus, downloadStatus, deleteStatus) => {
      caller = nextCaller;
      await request(app.getHttpServer())
        .post('/api/attachments')
        .field('groupId', String(GROUP_ID))
        .attach('file', PDF_BYTES, 'Sylabus.pdf')
        .expect(uploadStatus);
      await request(app.getHttpServer())
        .get('/api/attachments')
        .query({ groupId: GROUP_ID })
        .expect(listStatus);
      await request(app.getHttpServer())
        .get(`/api/attachments/${ATTACHMENT_ID}`)
        .expect(downloadStatus);
      await request(app.getHttpServer())
        .delete(`/api/attachments/${ATTACHMENT_ID}`)
        .expect(deleteStatus);
    },
  );

  it('sets download headers for a PDF, including a UTF-8 filename', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/attachments/${ATTACHMENT_ID}`)
      .expect(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(response.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
    expect(response.headers['content-disposition']).toContain('inline;');
    expect(response.headers['content-disposition']).toContain("filename*=UTF-8''Sylabus%20%C5%82%C3%B3d%C5%BA.pdf");
  });

  it('uses attachment disposition for a zip', async () => {
    attachmentsService.openForDownload.mockResolvedValue({
      stream: (await import('node:stream')).Readable.from(Buffer.from('PK')),
      mimeType: 'application/zip',
      sizeBytes: 2,
      originalFilename: 'pack.zip',
    });
    const response = await request(app.getHttpServer())
      .get(`/api/attachments/${ATTACHMENT_ID}`)
      .expect(200);
    expect(response.headers['content-disposition']).toContain('attachment;');
  });

  it('rejects a non-UUID attachment id with 400', async () => {
    await request(app.getHttpServer())
      .get('/api/attachments/not-a-uuid')
      .expect(400);
  });

  it('rejects an internal group id below the public offset', async () => {
    await request(app.getHttpServer())
      .get('/api/attachments')
      .query({ groupId: INTERNAL_GROUP_ID })
      .expect(400);
    expect(attachmentsService.list).not.toHaveBeenCalled();
  });

  it('passes the internal group id to the service', async () => {
    await request(app.getHttpServer())
      .get('/api/attachments')
      .query({ groupId: GROUP_ID })
      .expect(200);
    expect(attachmentsService.list).toHaveBeenCalledWith(expect.anything(), INTERNAL_GROUP_ID);
  });

  it('accepts groupId from the query string on upload', async () => {
    await request(app.getHttpServer())
      .post('/api/attachments')
      .query({ groupId: GROUP_ID })
      .attach('file', PDF_BYTES, 'Sylabus.pdf')
      .expect(201);
    expect(attachmentsService.upload).toHaveBeenCalledWith(
      expect.anything(),
      INTERNAL_GROUP_ID,
      expect.objectContaining({ originalname: 'Sylabus.pdf' }),
    );
  });

  it('keeps a UTF-8 Cyrillic upload filename', async () => {
    const originalFilename = 'Знімок екрана 2026-12-08 о 16.13.43.png';
    await request(app.getHttpServer())
      .post('/api/attachments')
      .field('groupId', String(GROUP_ID))
      .attach('file', PDF_BYTES, originalFilename)
      .expect(201);
    expect(attachmentsService.upload).toHaveBeenCalledWith(
      expect.anything(),
      INTERNAL_GROUP_ID,
      expect.objectContaining({ originalname: originalFilename }),
    );
  });
});
