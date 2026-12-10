import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../../constants/group-api-constants';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import type { AdminGroupTemplateRawRow } from './admin-group-template.types';
import { AdminGroupTemplatesAccessService } from './admin-group-templates-access.service';
import { AdminGroupTemplatesService } from './admin-group-templates.service';

interface MockQueryBuilder {
  innerJoin: jest.Mock;
  leftJoin: jest.Mock;
  select: jest.Mock;
  addSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  offset: jest.Mock;
  limit: jest.Mock;
  getCount: jest.Mock;
  getRawMany: jest.Mock;
  getRawOne: jest.Mock;
}

function createMockQueryBuilder(): MockQueryBuilder {
  return {
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    getCount: jest.fn(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
  };
}

function buildRawRow(overrides: Partial<AdminGroupTemplateRawRow> = {}): AdminGroupTemplateRawRow {
  return {
    id: 10,
    name: 'Algorithms Course Template',
    description: 'Full semester course layout',
    isPublic: true,
    organizationId: 2,
    baseGroupId: 5,
    liveGroupName: 'Algorithms 2026',
    liveGroupSubjectName: 'Algorithms and Data Structures',
    snapshotGroupName: 'Algorithms Snapshot',
    snapshotGroupSubjectName: 'Snapshot Subject',
    creatorAccountId: 3,
    creatorNickname: 'ProfA',
    creatorFirstName: 'Jan',
    creatorLastName: 'Kowalski',
    creatorShowNickname: true,
    createdAt: new Date('2026-11-20T10:00:00.000Z'),
    publishedAt: new Date('2026-11-21T12:30:00.000Z'),
    ...overrides,
  };
}

describe('AdminGroupTemplatesService', () => {
  let service: AdminGroupTemplatesService;
  let mockAccessService: {
    resolveActor: jest.Mock;
    resolveTargetOrganizationId: jest.Mock;
    assertCanManageOrganization: jest.Mock;
  };
  let mockQueryBuilder: MockQueryBuilder;
  let mockTemplatesRepository: {
    createQueryBuilder: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };
  const mockRequest = {} as Request;

  beforeEach(async () => {
    mockQueryBuilder = createMockQueryBuilder();
    mockAccessService = {
      resolveActor: jest.fn().mockResolvedValue({ userId: 7, isSuperAdmin: false, organizationId: 2 }),
      resolveTargetOrganizationId: jest.fn().mockReturnValue(2),
      assertCanManageOrganization: jest.fn(),
    };
    mockTemplatesRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminGroupTemplatesService,
        { provide: AdminGroupTemplatesAccessService, useValue: mockAccessService },
        { provide: getRepositoryToken(GroupTemplateEntity), useValue: mockTemplatesRepository },
      ],
    }).compile();
    service = module.get<AdminGroupTemplatesService>(AdminGroupTemplatesService);
  });

  describe('listTemplates', () => {
    it('returns paginated metadata with public group id, source group name, and no data field', async () => {
      mockQueryBuilder.getCount.mockResolvedValue(1);
      mockQueryBuilder.getRawMany.mockResolvedValue([buildRawRow()]);
      const actualResult = await service.listTemplates(mockRequest, { limit: 10, offset: 0 });
      expect(actualResult.total).toBe(1);
      expect(actualResult.limit).toBe(10);
      expect(actualResult.offset).toBe(0);
      expect(actualResult.items).toHaveLength(1);
      expect(actualResult.items[0]).toEqual({
        id: 10,
        name: 'Algorithms Course Template',
        description: 'Full semester course layout',
        isPublic: true,
        organizationId: 2,
        baseGroupId: 5 + GROUP_RESPONSE_GROUP_ID_OFFSET,
        groupName: 'Algorithms 2026',
        groupSubjectName: 'Algorithms and Data Structures',
        creatorAccountId: 3,
        creatorNickname: 'ProfA',
        creatorLegalName: 'Jan Kowalski',
        creatorDisplayName: 'ProfA (Jan Kowalski)',
        createdAt: '2026-11-20T10:00:00.000Z',
        publishedAt: '2026-11-21T12:30:00.000Z',
      });
      expect('data' in actualResult.items[0]).toBe(false);
      expect(mockQueryBuilder.where).toHaveBeenCalledWith('t.is_public = :isPublic', { isPublic: true });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith('acc.organization_id = :organizationId', {
        organizationId: 2,
      });
    });

    it('falls back to snapshot group name and subject when source group was deleted', async () => {
      mockQueryBuilder.getCount.mockResolvedValue(1);
      mockQueryBuilder.getRawMany.mockResolvedValue([
        buildRawRow({
          baseGroupId: null,
          liveGroupName: null,
          liveGroupSubjectName: null,
          snapshotGroupName: 'Archived Course',
          snapshotGroupSubjectName: 'Databases',
        }),
      ]);
      const actualResult = await service.listTemplates(mockRequest, {});
      expect(actualResult.items[0].baseGroupId).toBeNull();
      expect(actualResult.items[0].groupName).toBe('Archived Course');
      expect(actualResult.items[0].groupSubjectName).toBe('Databases');
    });

    it('omits organization filter when super administrator lists all organizations', async () => {
      mockAccessService.resolveActor.mockResolvedValue({ userId: 1, isSuperAdmin: true, organizationId: 1 });
      mockAccessService.resolveTargetOrganizationId.mockReturnValue(null);
      mockQueryBuilder.getCount.mockResolvedValue(0);
      mockQueryBuilder.getRawMany.mockResolvedValue([]);
      await service.listTemplates(mockRequest, {});
      expect(mockQueryBuilder.andWhere).not.toHaveBeenCalledWith(
        'acc.organization_id = :organizationId',
        expect.anything(),
      );
    });

    it('escapes ILIKE wildcards when search query is provided', async () => {
      mockQueryBuilder.getCount.mockResolvedValue(0);
      mockQueryBuilder.getRawMany.mockResolvedValue([]);
      await service.listTemplates(mockRequest, { search: '100%_test!ok' });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining("ESCAPE '!'"),
        { search: '%100!%!_test!!ok%' },
      );
    });
  });

  describe('getTemplateById', () => {
    it('returns metadata of an existing public template after organization check', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 15, organizationId: 2 }));
      const actualItem = await service.getTemplateById(mockRequest, 15);
      expect(actualItem.id).toBe(15);
      expect(mockAccessService.assertCanManageOrganization).toHaveBeenCalledWith(
        { userId: 7, isSuperAdmin: false, organizationId: 2 },
        2,
      );
    });

    it('throws NotFoundException when template is missing or private', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(undefined);
      await expect(service.getTemplateById(mockRequest, 999)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws ForbiddenException when organization administrator accesses another organization template', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 20, organizationId: 9 }));
      mockAccessService.assertCanManageOrganization.mockImplementation(() => {
        throw new ForbiddenException('Not authorized to manage templates of another organization');
      });
      await expect(service.getTemplateById(mockRequest, 20)).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('updateTemplate', () => {
    it('throws BadRequestException when neither name nor description is provided', async () => {
      await expect(service.updateTemplate(mockRequest, 10, {})).rejects.toBeInstanceOf(BadRequestException);
      expect(mockTemplatesRepository.update).not.toHaveBeenCalled();
    });

    it('updates only name and description and returns refreshed metadata', async () => {
      mockQueryBuilder.getRawOne
        .mockResolvedValueOnce(buildRawRow({ id: 10, organizationId: 2 }))
        .mockResolvedValueOnce(buildRawRow({ id: 10, name: 'Renamed', description: 'New desc', organizationId: 2 }));
      const actualItem = await service.updateTemplate(mockRequest, 10, {
        name: 'Renamed',
        description: 'New desc',
      });
      expect(mockTemplatesRepository.update).toHaveBeenCalledWith(
        { id: 10, isPublic: true },
        { name: 'Renamed', description: 'New desc' },
      );
      expect(actualItem.name).toBe('Renamed');
      expect(actualItem.description).toBe('New desc');
    });

    it('allows clearing description to null without changing name', async () => {
      mockQueryBuilder.getRawOne
        .mockResolvedValueOnce(buildRawRow({ id: 10, organizationId: 2 }))
        .mockResolvedValueOnce(buildRawRow({ id: 10, description: null, organizationId: 2 }));
      const actualItem = await service.updateTemplate(mockRequest, 10, { description: null });
      expect(mockTemplatesRepository.update).toHaveBeenCalledWith(
        { id: 10, isPublic: true },
        { description: null },
      );
      expect(actualItem.description).toBeNull();
    });

    it('throws NotFoundException when target template does not exist in gallery', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(undefined);
      await expect(service.updateTemplate(mockRequest, 404, { name: 'New' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockTemplatesRepository.update).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when editing another organization template', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 20, organizationId: 9 }));
      mockAccessService.assertCanManageOrganization.mockImplementation(() => {
        throw new ForbiddenException('Not authorized');
      });
      await expect(service.updateTemplate(mockRequest, 20, { name: 'Hacked' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(mockTemplatesRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteTemplate', () => {
    it('deletes public template after verifying organization ownership', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 10, organizationId: 2 }));
      await service.deleteTemplate(mockRequest, 10);
      expect(mockAccessService.assertCanManageOrganization).toHaveBeenCalledWith(
        { userId: 7, isSuperAdmin: false, organizationId: 2 },
        2,
      );
      expect(mockTemplatesRepository.delete).toHaveBeenCalledWith({ id: 10, isPublic: true });
    });

    it('throws NotFoundException when delete affects zero rows due to concurrent change', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 10, organizationId: 2 }));
      mockTemplatesRepository.delete.mockResolvedValue({ affected: 0 });
      await expect(service.deleteTemplate(mockRequest, 10)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException when template is missing or private', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(undefined);
      await expect(service.deleteTemplate(mockRequest, 404)).rejects.toBeInstanceOf(NotFoundException);
      expect(mockTemplatesRepository.delete).not.toHaveBeenCalled();
    });

    it('throws ForbiddenException when deleting another organization template', async () => {
      mockQueryBuilder.getRawOne.mockResolvedValue(buildRawRow({ id: 20, organizationId: 9 }));
      mockAccessService.assertCanManageOrganization.mockImplementation(() => {
        throw new ForbiddenException('Not authorized');
      });
      await expect(service.deleteTemplate(mockRequest, 20)).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockTemplatesRepository.delete).not.toHaveBeenCalled();
    });
  });
});
