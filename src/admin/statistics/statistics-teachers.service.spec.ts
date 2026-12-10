import { DataSource } from 'typeorm';

import { STATISTICS_PAGE_LIMIT_DEFAULT } from '../../constants/statistics-constants';
import { StatisticsTeachersService } from './statistics-teachers.service';

describe('StatisticsTeachersService', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');

  function createService(): { service: StatisticsTeachersService; queries: string[] } {
    const queries: string[] = [];
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('AS total')) {
          return [{ total: 1 }];
        }
        if (sql.includes('LIMIT $5')) {
          return [{
            teacher_user_id: 9,
            groups_total: 3,
            groups_qualifying: 2,
            students_in_qualifying: 8,
            teacher_name: 'Ada',
            teacher_surname: 'Lovelace',
            teacher_email: 'ada@example.test',
            organizations: [{ id: 2, name: 'Org' }],
          }];
        }
        if (sql.includes('group_id')) {
          return [{
            group_id: 4,
            group_name: 'Algebra',
            created_at: null,
            teacher_user_id: 9,
            organization_id: 2,
            organization_name: 'Org',
            students: 5,
            active_in_window: true,
            qualifies: true,
          }];
        }
        return [{ user_id: 9, last_activity_at: '2026-12-01T10:00:00.000Z' }];
      }),
    };
    return {
      service: new StatisticsTeachersService(dataSource as unknown as DataSource),
      queries,
    };
  }

  it('pages lecturers in SQL and loads groups only for that page', async () => {
    const { service, queries } = createService();

    const body = await service.getTeachers({ from: '2026-12-01', to: '2026-12-02', limit: 1, offset: 0 }, now);

    expect(queries.some((sql) => sql.includes('LIMIT $5'))).toBe(true);
    expect(queries.some((sql) => sql.includes('ANY($5::int[])'))).toBe(true);
    expect(body.total).toBe(1);
    expect(body.limit).toBe(1);
    expect(body.items[0]).toMatchObject({
      userId: 9,
      displayName: 'Ada Lovelace',
      meetsTarget: true,
      groups: [{ id: 4, name: 'Algebra', qualifies: true }],
    });
  });

  it('does not load group rows when the page is empty', async () => {
    const queries: string[] = [];
    const dataSource = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('AS total')) {
          return [{ total: 0 }];
        }
        return [];
      }),
    };
    const service = new StatisticsTeachersService(dataSource as unknown as DataSource);

    const body = await service.getTeachers({}, now);

    expect(body.items).toEqual([]);
    expect(body.limit).toBe(STATISTICS_PAGE_LIMIT_DEFAULT);
    expect(queries.some((sql) => sql.includes('ANY($5::int[])'))).toBe(false);
  });
});
