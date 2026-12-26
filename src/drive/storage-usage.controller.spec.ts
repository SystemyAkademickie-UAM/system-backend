import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { DriveService } from './drive-service';
import { StorageUsageController } from './storage-usage.controller';

describe('StorageUsageController', () => {
  it('delegates to DriveService.getStorageUsage', async () => {
    const usage = {
      quotaBytes: 100,
      usedBytes: 40,
      availableBytes: 60,
      usagePercent: 40,
      maxFileSizeBytes: 1024,
      entryImageMaxDimension: 1600,
    };
    const driveService = { getStorageUsage: jest.fn().mockResolvedValue(usage) };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StorageUsageController],
      providers: [{ provide: DriveService, useValue: driveService }],
    }).compile();
    const controller = module.get(StorageUsageController);
    const req = {} as Request;

    await expect(controller.getUsage(req)).resolves.toBe(usage);
    expect(driveService.getStorageUsage).toHaveBeenCalledWith(req, undefined);
  });

  it('forwards the public groupId query to DriveService.getStorageUsage', async () => {
    const usage = {
      quotaBytes: 50,
      usedBytes: 10,
      availableBytes: 40,
      usagePercent: 20,
      maxFileSizeBytes: 10,
      entryImageMaxFileBytes: 10,
      entryImageMaxDimension: 1600,
    };
    const driveService = { getStorageUsage: jest.fn().mockResolvedValue(usage) };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StorageUsageController],
      providers: [{ provide: DriveService, useValue: driveService }],
    }).compile();
    const controller = module.get(StorageUsageController);
    const req = {} as Request;

    await expect(controller.getUsage(req, '100012')).resolves.toBe(usage);
    expect(driveService.getStorageUsage).toHaveBeenCalledWith(req, '100012');
  });
});
