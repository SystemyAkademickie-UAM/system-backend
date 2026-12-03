import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { AdminGroupTemplatesController } from './admin-group-templates.controller';
import { AdminGroupTemplatesService } from './admin-group-templates.service';
import { ListAdminGroupTemplatesQueryDto } from './dto/list-admin-group-templates.query.dto';
import { UpdateAdminGroupTemplateDto } from './dto/update-admin-group-template.dto';

describe('AdminGroupTemplatesController', () => {
  let controller: AdminGroupTemplatesController;
  let mockService: {
    listTemplates: jest.Mock;
    getTemplateById: jest.Mock;
    updateTemplate: jest.Mock;
    deleteTemplate: jest.Mock;
  };
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const mockRequest = {} as Request;

  beforeEach(async () => {
    mockService = {
      listTemplates: jest.fn(),
      getTemplateById: jest.fn(),
      updateTemplate: jest.fn(),
      deleteTemplate: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminGroupTemplatesController],
      providers: [{ provide: AdminGroupTemplatesService, useValue: mockService }],
    }).compile();
    controller = module.get<AdminGroupTemplatesController>(AdminGroupTemplatesController);
  });

  it('delegates listTemplates to service', async () => {
    const inputQuery = { limit: 20, offset: 0 };
    const expectedResponse = { items: [], total: 0, limit: 20, offset: 0 };
    mockService.listTemplates.mockResolvedValue(expectedResponse);
    const actualResponse = await controller.listTemplates(mockRequest, inputQuery);
    expect(actualResponse).toBe(expectedResponse);
    expect(mockService.listTemplates).toHaveBeenCalledWith(mockRequest, inputQuery);
  });

  it('delegates getTemplate to service', async () => {
    const expectedItem = { id: 5, name: 'Template' };
    mockService.getTemplateById.mockResolvedValue(expectedItem);
    const actualItem = await controller.getTemplate(mockRequest, 5);
    expect(actualItem).toBe(expectedItem);
    expect(mockService.getTemplateById).toHaveBeenCalledWith(mockRequest, 5);
  });

  it('delegates updateTemplate to service', async () => {
    const inputDto = { name: 'Updated', description: 'New summary' };
    const expectedItem = { id: 5, name: 'Updated', description: 'New summary' };
    mockService.updateTemplate.mockResolvedValue(expectedItem);
    const actualItem = await controller.updateTemplate(mockRequest, 5, inputDto);
    expect(actualItem).toBe(expectedItem);
    expect(mockService.updateTemplate).toHaveBeenCalledWith(mockRequest, 5, inputDto);
  });

  it('delegates deleteTemplate to service', async () => {
    mockService.deleteTemplate.mockResolvedValue(undefined);
    await controller.deleteTemplate(mockRequest, 5);
    expect(mockService.deleteTemplate).toHaveBeenCalledWith(mockRequest, 5);
  });

  describe('DTO validation', () => {
    it('rejects attempts to modify template content data or visibility in UpdateAdminGroupTemplateDto', async () => {
      await expect(
        validationPipe.transform(
          { name: 'Valid', data: { badges: [] } },
          { type: 'body', metatype: UpdateAdminGroupTemplateDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        validationPipe.transform(
          { name: 'Valid', isPublic: false },
          { type: 'body', metatype: UpdateAdminGroupTemplateDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects null or blank whitespace-only template name and normalizes empty description to null', async () => {
      await expect(
        validationPipe.transform(
          { name: null },
          { type: 'body', metatype: UpdateAdminGroupTemplateDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        validationPipe.transform(
          { name: '   ' },
          { type: 'body', metatype: UpdateAdminGroupTemplateDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      const actualNormalized = (await validationPipe.transform(
        { name: '  Clean Name  ', description: '   ' },
        { type: 'body', metatype: UpdateAdminGroupTemplateDto },
      )) as UpdateAdminGroupTemplateDto;
      expect(actualNormalized.name).toBe('Clean Name');
      expect(actualNormalized.description).toBeNull();
    });

    it('validates pagination and rejects invalid query params in ListAdminGroupTemplatesQueryDto', async () => {
      const actualQuery = (await validationPipe.transform(
        { limit: '25', offset: '5', search: '  algo  ', organizationId: '2' },
        { type: 'query', metatype: ListAdminGroupTemplatesQueryDto },
      )) as ListAdminGroupTemplatesQueryDto;
      expect(actualQuery).toEqual({ limit: 25, offset: 5, search: 'algo', organizationId: 2 });
      await expect(
        validationPipe.transform(
          { limit: '101' },
          { type: 'query', metatype: ListAdminGroupTemplatesQueryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        validationPipe.transform(
          { limit: '10abc' },
          { type: 'query', metatype: ListAdminGroupTemplatesQueryDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
