import { DataSource } from 'typeorm';

import { STATISTICS_ORDER_ASC, STATISTICS_SORT_NAME } from '../../constants/statistics-constants';
import { StatisticsOrganizationsService } from './statistics-organizations.service';

describe('StatisticsOrganizationsService', () => {
  it('sorts by the allow-listed column and maps one organization', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const dataSource = {
      query: jest.fn(async (sql: string, params: unknown[]) => {
        queries.push({ sql, params });
        return [{
          total: 1,
          id: 2,
          name: 'Wydział',
          is_active: true,
          login_method: 'email',
          account_limit: 100,
          storage_quota_bytes: 1000,
          students: 8,
          lecturers: 2,
          administrators: 1,
          accounts_total: 11,
          groups: 3,
          drive_bytes: 50,
          active_users: 4,
          last_activity_at: '2026-12-01T10:00:00.000Z',
        }];
      }),
    };
    const service = new StatisticsOrganizationsService(dataSource as unknown as DataSource);

    const body = await service.getOrganizations(
      { from: '2026-12-01', to: '2026-12-02', sort: STATISTICS_SORT_NAME, order: STATISTICS_ORDER_ASC },
      new Date('2026-12-02T12:00:00.000Z'),
    );

    const list = queries.find((query) => query.sql.includes('ORDER BY'));
    expect(list?.sql).toContain('ORDER BY o.name ASC');
    expect(list?.sql).not.toContain('name;');
    expect(body.total).toBe(1);
    expect(body.items[0]).toMatchObject({
      id: 2,
      name: 'Wydział',
      isActive: true,
      loginMethod: 'email',
      activeUsers: 4,
    });
  });
});
