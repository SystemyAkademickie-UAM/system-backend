import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { AdminOrganizationStorageController } from './admin-organization-storage.controller';
import { AdminOrganizationStorageService } from './admin-organization-storage.service';
import {
  OrganizationDashboardDetailDto,
  OrganizationStorageDetailDto,
} from './dto/admin-organization-storage.dto';

describe('AdminOrganizationStorageController', () => {
  let controller: AdminOrganizationStorageController;
  let service: {
    getOrganizationDashboard: jest.Mock;
    getOrganizationStorage: jest.Mock;
    deleteOrganizationFile: jest.Mock;
  };

  const req = {} as Request;

  beforeEach(async () => {
    service = {
      getOrganizationDashboard: jest.fn(),
      getOrganizationStorage: jest.fn(),
      deleteOrganizationFile: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminOrganizationStorageController],
      providers: [
        {
          provide: AdminOrganizationStorageService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get(AdminOrganizationStorageController);
  });

  it('delegates getDashboard to storageService', async () => {
    const mockDashboard = {
      organization: { id: 1, name: 'Org 1' },
      summary: {},
    } as OrganizationDashboardDetailDto;
    service.getOrganizationDashboard.mockResolvedValue(mockDashboard);

    const result = await controller.getDashboard(req, 1);

    expect(service.getOrganizationDashboard).toHaveBeenCalledWith(req, 1);
    expect(result).toBe(mockDashboard);
  });

  it('delegates getStorage to storageService', async () => {
    const mockStorage = {
      organizationId: 1,
      folderPath: 'storage/drive/1',
      files: [],
    } as unknown as OrganizationStorageDetailDto;
    service.getOrganizationStorage.mockResolvedValue(mockStorage);

    const result = await controller.getStorage(req, 1);

    expect(service.getOrganizationStorage).toHaveBeenCalledWith(req, 1);
    expect(result).toBe(mockStorage);
  });

  it('delegates deleteFile and treats force=true as a boolean', async () => {
    const ref = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
    const response = { ref, releasedBytes: 10, usage: { usedBytes: 0 } };
    service.deleteOrganizationFile.mockResolvedValue(response);

    const result = await controller.deleteFile(req, 1, ref, 'true');

    expect(service.deleteOrganizationFile).toHaveBeenCalledWith(req, 1, ref, true);
    expect(result).toBe(response);
  });

  it('delegates deleteFile with force omitted as false', async () => {
    service.deleteOrganizationFile.mockResolvedValue({ ref: '3fa85f64-5717-4562-b3fc-2c963f66afa6' });

    await controller.deleteFile(req, 1, '3fa85f64-5717-4562-b3fc-2c963f66afa6', undefined);

    expect(service.deleteOrganizationFile).toHaveBeenCalledWith(
      req,
      1,
      '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      false,
    );
  });
});
