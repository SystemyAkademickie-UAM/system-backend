import { DataSource } from 'typeorm';

import { STATISTICS_STORED_TIMESTAMP_ZONE, STATISTICS_TIMEZONE } from '../../constants/statistics-constants';
import { StatisticsActivityService } from './statistics-activity.service';

describe('StatisticsActivityService', () => {
  it('maps one day and the snapshot', async () => {
    const dataSource = {
      query: jest.fn(async () => [{
        date: '2026-12-01',
        active_users: 4,
        logins: 6,
        unique_logins: 3,
        registrations: 1,
        unique_users: 4,
        dau: 4,
        wau: 5,
        mau: 6,
        since: '2026-11-01',
      }]),
    };
    const service = new StatisticsActivityService(dataSource as unknown as DataSource);

    const body = await service.getActivity(
      { from: '2026-12-01', to: '2026-12-02' },
      new Date('2026-12-02T12:00:00.000Z'),
    );

    expect(body.series).toEqual([
      { date: '2026-12-01', activeUsers: 4, signIns: 6, uniqueSignIns: 3, registrations: 1 },
    ]);
    expect(body.totals).toEqual({ uniqueActiveUsers: 4, signIns: 6, registrations: 1 });
    expect(body.snapshot).toMatchObject({ dau: 4, wau: 5, mau: 6 });
    expect(body.coverage.userActivitySince).toBe('2026-11-01');
    const calls = dataSource.query.mock.calls as unknown[][];
    const seriesSql = String(calls.find((call) => String(call[0]).includes('eula_accepted_at'))?.[0]);
    expect(seriesSql).toContain(`AT TIME ZONE '${STATISTICS_STORED_TIMESTAMP_ZONE}'`);
    expect(seriesSql).toContain(`AT TIME ZONE '${STATISTICS_TIMEZONE}'`);
  });
});
