import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { BackupService } from '../backup/backup.service';
import { LogStoreService } from '../../ops/logs/log-store.service';
import { RequestMetricsService } from '../../ops/metrics/request-metrics.service';
import { StatisticsSystemService } from './statistics-system.service';

describe('StatisticsSystemService', () => {
  it('stays available when the database check fails and reports the last flush error', async () => {
    const dataSource = { query: jest.fn().mockRejectedValue(new Error('database down')) };
    const backup = { getBackupStatus: jest.fn().mockRejectedValue(new Error('backup down')) };
    const logs = { getRetentionTtlDays: jest.fn().mockReturnValue(90), listAvailableDates: jest.fn().mockReturnValue(['2026-12-01']) };
    const metrics = {
      getCollectorState: jest.fn().mockResolvedValue({
        enabled: true,
        since: null,
        lastFlushAt: null,
        lastFlushError: 'database down',
        pendingKeys: 2,
      }),
    };
    const service = new StatisticsSystemService(
      dataSource as unknown as DataSource,
      backup as unknown as BackupService,
      logs as unknown as LogStoreService,
      metrics as unknown as RequestMetricsService,
    );

    const body = await service.getSystem({ hostname: 'localhost' } as Request, new Date('2026-12-02T12:00:00.000Z'));

    expect(body.database).toMatchObject({ ok: false, latencyMs: null, version: null });
    expect(body.backup.totalStorageSizeBytes).toBe(0);
    expect(body.collector).toEqual({
      enabled: true,
      since: null,
      lastFlushAt: null,
      lastFlushError: 'database down',
      pendingBuckets: 2,
    });
    expect(body.logs).toEqual({ retentionDays: 90, daysAvailable: 1 });
  });
});
