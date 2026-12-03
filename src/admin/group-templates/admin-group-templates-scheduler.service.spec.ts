import { Test, TestingModule } from '@nestjs/testing';

import { AdminGroupTemplatesRetentionService } from './admin-group-templates-retention.service';
import { AdminGroupTemplatesSchedulerService } from './admin-group-templates-scheduler.service';

describe('AdminGroupTemplatesSchedulerService', () => {
  let scheduler: AdminGroupTemplatesSchedulerService;
  let mockRetentionService: { purgeExpiredTemplates: jest.Mock };

  beforeEach(async () => {
    mockRetentionService = { purgeExpiredTemplates: jest.fn().mockResolvedValue(0) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminGroupTemplatesSchedulerService,
        { provide: AdminGroupTemplatesRetentionService, useValue: mockRetentionService },
      ],
    }).compile();
    scheduler = module.get<AdminGroupTemplatesSchedulerService>(AdminGroupTemplatesSchedulerService);
  });

  it('calls purgeExpiredTemplates when triggered', async () => {
    mockRetentionService.purgeExpiredTemplates.mockResolvedValue(2);
    await scheduler.handleScheduledPurge();
    expect(mockRetentionService.purgeExpiredTemplates).toHaveBeenCalledTimes(1);
  });

  it('skips overlapping runs while a purge is already in progress', async () => {
    let resolvePurge!: (value: number) => void;
    mockRetentionService.purgeExpiredTemplates.mockReturnValue(
      new Promise<number>((resolve) => {
        resolvePurge = resolve;
      }),
    );
    const firstRun = scheduler.handleScheduledPurge();
    const secondRun = scheduler.handleScheduledPurge();
    expect(mockRetentionService.purgeExpiredTemplates).toHaveBeenCalledTimes(1);
    resolvePurge(0);
    await Promise.all([firstRun, secondRun]);
  });

  it('catches purge errors without throwing and resets running guard', async () => {
    mockRetentionService.purgeExpiredTemplates.mockRejectedValueOnce(new Error('DB timeout'));
    await expect(scheduler.handleScheduledPurge()).resolves.toBeUndefined();
    mockRetentionService.purgeExpiredTemplates.mockResolvedValueOnce(1);
    await scheduler.handleScheduledPurge();
    expect(mockRetentionService.purgeExpiredTemplates).toHaveBeenCalledTimes(2);
  });
});
