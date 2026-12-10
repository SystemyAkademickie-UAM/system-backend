import { DataSource } from 'typeorm';

import { BackupService } from '../backup/backup.service';
import { STUDENT_ROLE_NAME } from '../../constants/role-name-constants';
import { StatisticsOverviewService } from './statistics-overview.service';

describe('StatisticsOverviewService', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');

  function createService(backup: { getBackupStatus: jest.Mock }): StatisticsOverviewService {
    const dataSource = {
      query: jest.fn(async () => [{
        total: 3,
        active: 2,
        registration_completed: 1,
        role: STUDENT_ROLE_NAME,
        accounts: 4,
        with_students: 1,
        drive_bytes: 10,
        sign_in_events: 5,
        unique_logged_in_users: 2,
        dau: 1,
        wau: 2,
        mau: 3,
        requests: 10,
        total_duration_ms: 1000,
        errors_4xx: 1,
        errors_5xx: 0,
      }]),
    };
    return new StatisticsOverviewService(
      dataSource as unknown as DataSource,
      backup as unknown as BackupService,
    );
  }

  it('maps account, activity, and request totals from the query rows', async () => {
    const service = createService({
      getBackupStatus: jest.fn().mockResolvedValue({
        lastBackupAt: '2026-12-01T00:00:00.000Z',
        lastManualBackupAt: null,
        isManualBackupOverdue: false,
        autoBackupsCount: 1,
      }),
    });

    const body = await service.getOverview({ from: '2026-12-01', to: '2026-12-02', organizationId: 11 }, now);

    expect(body.totals.accountsByRole.student).toBe(4);
    expect(body.activeUsers).toMatchObject({ dau: 1, wau: 2, mau: 3 });
    expect(body.requests.total).toBe(10);
    expect(body.requests.organizationId).toBeNull();
    expect(body.range.organizationId).toBe(11);
    expect(body.backup.lastBackupAt).toBe('2026-12-01T00:00:00.000Z');
  });

  it('returns an empty backup block when the backup status cannot be read', async () => {
    const service = createService({ getBackupStatus: jest.fn().mockRejectedValue(new Error('down')) });

    const body = await service.getOverview({}, now);

    expect(body.backup).toEqual({
      lastBackupAt: null,
      lastManualBackupAt: null,
      isManualBackupOverdue: false,
      autoBackupsCount: 0,
    });
  });
});
