import type { Request } from 'express';
import { DataSource } from 'typeorm';

import { StatisticsRequirementsService } from './statistics-requirements.service';

describe('StatisticsRequirementsService', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');
  const req = { hostname: 'maq.wmi.amu.edu.pl' } as Request;

  function createService(options: {
    uniqueUsers: number;
    requests: number;
    totalDurationMs: number;
    qualifyingGroups: number;
  }): StatisticsRequirementsService {
    const dataSource = {
      query: jest.fn(async (sql: string) => routeQuery(sql, options)),
    };
    return new StatisticsRequirementsService(dataSource as unknown as DataSource);
  }

  it('marks 50 users, a 2000 ms average, and two groups as met', async () => {
    const service = createService({ uniqueUsers: 50, requests: 100, totalDurationMs: 200_000, qualifyingGroups: 2 });

    const actual = await service.getRequirements({}, req, now);

    expect(actual.availability).toMatchObject({ met: true, uniqueUsers: { actual: 50, met: true } });
    expect(actual.performance).toMatchObject({ met: true, actual: { averageResponseMs: 2000, requests: 100 } });
    expect(actual.adoption).toMatchObject({ met: true, actual: { teachersMeetingTarget: 1, qualifyingGroups: 2 } });
  });

  it('misses the boundary just below each target', async () => {
    const service = createService({ uniqueUsers: 49, requests: 99, totalDurationMs: 99, qualifyingGroups: 1 });

    const actual = await service.getRequirements({}, req, now);

    expect(actual.availability).toMatchObject({ uniqueUsers: { actual: 49, met: false } });
    expect(actual.performance).toMatchObject({ met: false });
    expect(actual.adoption).toMatchObject({ met: false });
  });

  it('misses performance when the average is 2000.1 ms', async () => {
    const service = createService({ uniqueUsers: 50, requests: 100, totalDurationMs: 200_010, qualifyingGroups: 2 });

    const actual = await service.getRequirements({}, req, now);

    expect(actual.performance).toMatchObject({ met: false, actual: { averageResponseMs: 2000.1 } });
  });

  it('keeps request timing for the whole server when an organization is selected', async () => {
    const service = createService({ uniqueUsers: 50, requests: 100, totalDurationMs: 200_000, qualifyingGroups: 2 });

    const actual = await service.getRequirements({ organizationId: 11 }, req, now);

    expect(actual.range.organizationId).toBe(11);
    expect(actual.performance.organizationId).toBeNull();
    expect(actual.performance.actual.requests).toBe(100);
  });
});

function routeQuery(sql: string, options: {
  uniqueUsers: number;
  requests: number;
  totalDurationMs: number;
  qualifyingGroups: number;
}): unknown[] {
  if (sql.includes('statistics_database_ok')) {
    return [{}];
  }
  if (sql.includes('pg_postmaster_start_time') && !sql.includes('pg_database_size')) {
    return [{ started_at: new Date('2026-11-12T07:00:02.000Z') }];
  }
  if (sql.includes('AS unique_users')) {
    return [{ unique_users: options.uniqueUsers }];
  }
  if (sql.includes('GROUP BY role')) {
    return [{ role: 'student', users: options.uniqueUsers }];
  }
  if (sql.includes('unique_logged_in_users')) {
    return [{ unique_logged_in_users: options.uniqueUsers, sign_in_events: options.uniqueUsers }];
  }
  if (sql.includes('le_50')) {
    return [{
      requests: options.requests,
      total_duration_ms: options.totalDurationMs,
      max_duration_ms: options.totalDurationMs,
      peak_in_flight: 1,
      errors_5xx: 0,
      errors_4xx: 0,
      le_50: options.requests,
      le_100: 0,
      le_250: 0,
      le_500: 0,
      le_1000: 0,
      le_2000: 0,
      gt_2000: 0,
    }];
  }
  if (sql.includes('ORDER BY SUM(requests)')) {
    return [];
  }
  if (sql.includes('groups_qualifying')) {
    return [{
      teacher_user_id: 14,
      groups_total: options.qualifyingGroups,
      groups_qualifying: options.qualifyingGroups,
      students_in_qualifying: 2,
      teacher_name: 'Anna',
      teacher_surname: 'Nowak',
      teacher_email: 'anna@example.edu',
      organizations: [{ id: 11, name: 'Example' }],
    }];
  }
  if (sql.includes('activity_completed')) {
    return [];
  }
  if (sql.includes('MIN(')) {
    return [{ since: null }];
  }
  throw new Error(`Unexpected SQL: ${sql}`);
}
