import { DataSource } from 'typeorm';

import { StatisticsPerformanceService } from './statistics-performance.service';

describe('StatisticsPerformanceService', () => {
  it('does not mark the target met when there are too few requests, and drops the organization filter', async () => {
    const queries: string[] = [];
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        return [{
          requests: 10,
          total_duration_ms: 1000,
          max_duration_ms: 40,
          peak_in_flight: 2,
          peak_distinct_users: 3,
          errors_4xx: 0,
          errors_5xx: 0,
          le_50: 10,
          le_100: 0,
          le_250: 0,
          le_500: 0,
          le_1000: 0,
          le_2000: 0,
          gt_2000: 0,
          period_start: '2026-12-01T00:00:00.000Z',
          since: '2026-11-01T00:00:00.000Z',
          method: 'GET',
          route: '/api/groups/:groupId',
          average_ms: 100,
          max_ms: 40,
        }];
      }),
    };
    const service = new StatisticsPerformanceService(dataSource as unknown as DataSource);

    const body = await service.getPerformance(
      { from: '2026-12-01', to: '2026-12-02', organizationId: 11, granularity: 'hour' },
      new Date('2026-12-02T12:00:00.000Z'),
    );

    expect(body.range.organizationId).toBeNull();
    expect(body.summary.requests).toBe(10);
    expect(body.summary.met).toBe(false);
    expect(queries.some((sql) => sql.includes('$3'))).toBe(true);
  });
});
