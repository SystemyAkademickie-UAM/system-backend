import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';

import { MILLISECONDS_PER_DAY } from '../../constants/admin-group-templates-constants';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { OrganizationEntity } from '../../database/entities/organization.entity';
import { AdminGroupTemplatesAccessService } from './admin-group-templates-access.service';
import { AdminGroupTemplatesRetentionService } from './admin-group-templates-retention.service';

describe('AdminGroupTemplatesRetentionService', () => {
  let service: AdminGroupTemplatesRetentionService;
  let mockAccessService: { resolveActor: jest.Mock };
  let mockOrgRepository: {
    findOne: jest.Mock;
    find: jest.Mock;
    update: jest.Mock;
  };
  let mockDeleteQueryBuilder: {
    delete: jest.Mock;
    from: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    setParameters: jest.Mock;
    execute: jest.Mock;
  };
  let mockSubQueryBuilder: {
    select: jest.Mock;
    where: jest.Mock;
    getQuery: jest.Mock;
  };
  let mockTemplatesRepository: {
    createQueryBuilder: jest.Mock;
    manager: { createQueryBuilder: jest.Mock };
  };
  const mockRequest = {} as Request;

  beforeEach(async () => {
    mockAccessService = {
      resolveActor: jest.fn().mockResolvedValue({ userId: 7, isSuperAdmin: false, organizationId: 2 }),
    };
    mockOrgRepository = {
      findOne: jest.fn(),
      find: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    mockDeleteQueryBuilder = {
      delete: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 0 }),
    };
    mockSubQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getQuery: jest.fn().mockReturnValue('SELECT acc.id FROM auth.accounts acc WHERE acc.organization_id = :organizationId'),
    };
    mockTemplatesRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(mockDeleteQueryBuilder),
      manager: {
        createQueryBuilder: jest.fn().mockReturnValue(mockSubQueryBuilder),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminGroupTemplatesRetentionService,
        { provide: AdminGroupTemplatesAccessService, useValue: mockAccessService },
        { provide: getRepositoryToken(OrganizationEntity), useValue: mockOrgRepository },
        { provide: getRepositoryToken(GroupTemplateEntity), useValue: mockTemplatesRepository },
      ],
    }).compile();
    service = module.get<AdminGroupTemplatesRetentionService>(AdminGroupTemplatesRetentionService);
  });

  describe('getRetentionSettings', () => {
    it('returns retention settings for the administrator session organization', async () => {
      mockOrgRepository.findOne.mockResolvedValue({
        id: 2,
        isActive: true,
        templateAutoDeleteEnabled: true,
        templateAutoDeleteAfterDays: 60,
      });
      const actual = await service.getRetentionSettings(mockRequest);
      expect(actual).toEqual({ organizationId: 2, enabled: true, retentionDays: 60 });
    });

    it('rejects organization administrator requesting another organization', async () => {
      await expect(service.getRetentionSettings(mockRequest, 9)).rejects.toBeInstanceOf(ForbiddenException);
      expect(mockOrgRepository.findOne).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when super administrator has no organizationId in session or query', async () => {
      mockAccessService.resolveActor.mockResolvedValue({ userId: 1, isSuperAdmin: true, organizationId: null });
      await expect(service.getRetentionSettings(mockRequest)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when target organization does not exist or is inactive', async () => {
      mockOrgRepository.findOne.mockResolvedValue(null);
      await expect(service.getRetentionSettings(mockRequest)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateRetentionSettings', () => {
    it('updates enabled flag and retention days for target organization', async () => {
      mockOrgRepository.findOne.mockResolvedValue({ id: 2, isActive: true });
      const actual = await service.updateRetentionSettings(mockRequest, {
        enabled: true,
        retentionDays: 45,
      });
      expect(mockOrgRepository.update).toHaveBeenCalledWith(
        { id: 2 },
        { templateAutoDeleteEnabled: true, templateAutoDeleteAfterDays: 45 },
      );
      expect(actual).toEqual({ organizationId: 2, enabled: true, retentionDays: 45 });
    });

    it('allows disabling auto-delete while preserving retentionDays', async () => {
      mockAccessService.resolveActor.mockResolvedValue({ userId: 1, isSuperAdmin: true, organizationId: 1 });
      mockOrgRepository.findOne.mockResolvedValue({ id: 5, isActive: true });
      const actual = await service.updateRetentionSettings(mockRequest, {
        enabled: false,
        retentionDays: 90,
        organizationId: 5,
      });
      expect(mockOrgRepository.update).toHaveBeenCalledWith(
        { id: 5 },
        { templateAutoDeleteEnabled: false, templateAutoDeleteAfterDays: 90 },
      );
      expect(actual).toEqual({ organizationId: 5, enabled: false, retentionDays: 90 });
    });
  });

  describe('purgeExpiredTemplates', () => {
    it('returns 0 when no active organizations have auto-delete enabled', async () => {
      mockOrgRepository.find.mockResolvedValue([]);
      const actualDeleted = await service.purgeExpiredTemplates(new Date('2026-12-03T12:00:00.000Z'));
      expect(actualDeleted).toBe(0);
      expect(mockTemplatesRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('deletes expired public gallery templates using published_at fallback to created_at', async () => {
      const inputNow = new Date('2026-12-03T12:00:00.000Z');
      mockOrgRepository.find.mockResolvedValue([
        { id: 2, templateAutoDeleteAfterDays: 30 },
        { id: 4, templateAutoDeleteAfterDays: 7 },
      ]);
      mockDeleteQueryBuilder.execute
        .mockResolvedValueOnce({ affected: 3 })
        .mockResolvedValueOnce({ affected: 1 });
      const actualDeleted = await service.purgeExpiredTemplates(inputNow);
      expect(actualDeleted).toBe(4);
      const expectedCutoffOrg2 = new Date(inputNow.getTime() - 30 * MILLISECONDS_PER_DAY);
      expect(mockDeleteQueryBuilder.where).toHaveBeenCalledWith('is_public = :isPublic', { isPublic: true });
      expect(mockDeleteQueryBuilder.andWhere).toHaveBeenCalledWith(
        'COALESCE(published_at, created_at) <= :cutoff',
        { cutoff: expectedCutoffOrg2 },
      );
      expect(mockDeleteQueryBuilder.setParameters).toHaveBeenCalledWith({ organizationId: 2 });
      expect(mockDeleteQueryBuilder.setParameters).toHaveBeenCalledWith({ organizationId: 4 });
    });
  });
});
