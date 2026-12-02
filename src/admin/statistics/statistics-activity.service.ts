import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { readCount, toDateOnly } from './statistics-numbers';
import {
  STATISTICS_ACTIVE_SNAPSHOT_SQL,
  STATISTICS_ACTIVITY_SERIES_SQL,
  STATISTICS_COVERAGE_ACTIVITY_SQL,
  STATISTICS_UNIQUE_USERS_SQL,
} from './statistics-queries';
import { resolveStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { toRangeBody, type StatisticsRangeBody } from './statistics-response';

type ActivityPoint = {
  date: string;
  activeUsers: number;
  signIns: number;
  uniqueSignIns: number;
  registrations: number;
};

export type ActivityResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  coverage: { userActivitySince: string | null };
  granularity: 'day';
  totals: { uniqueActiveUsers: number; signIns: number; registrations: number };
  snapshot: { asOf: string; dau: number; wau: number; mau: number };
  series: ActivityPoint[];
};

/**
 * Daily activity, sign-ins, and registrations for the chart.
 */
@Injectable()
export class StatisticsActivityService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * One point per Warsaw day in the window, including days with zeros.
   */
  async getActivity(query: StatisticsRangeInput, now: Date = new Date()): Promise<ActivityResponse> {
    const range = resolveStatisticsRange(query, now);
    const dayParams = [range.fromDay, range.toDay, range.organizationId];
    const [series, uniqueRows, snapshot, coverage] = await Promise.all([
      this.dataSource.query(STATISTICS_ACTIVITY_SERIES_SQL, dayParams),
      this.dataSource.query(STATISTICS_UNIQUE_USERS_SQL, dayParams),
      this.dataSource.query(STATISTICS_ACTIVE_SNAPSHOT_SQL, [range.toDay, range.organizationId]),
      this.dataSource.query(STATISTICS_COVERAGE_ACTIVITY_SQL),
    ]);
    const points = (series as Array<Record<string, unknown>>).map((point) => ({
      date: String(point.date ?? ''),
      activeUsers: readCount(point.active_users),
      signIns: readCount(point.logins),
      uniqueSignIns: readCount(point.unique_logins),
      registrations: readCount(point.registrations),
    }));
    return {
      generatedAt: now.toISOString(),
      range: toRangeBody(range),
      coverage: { userActivitySince: toDateOnly(coverage[0]?.since) },
      granularity: 'day',
      totals: {
        uniqueActiveUsers: readCount(uniqueRows[0]?.unique_users),
        signIns: points.reduce((sum, point) => sum + point.signIns, 0),
        registrations: points.reduce((sum, point) => sum + point.registrations, 0),
      },
      snapshot: {
        asOf: range.toDay,
        dau: readCount(snapshot[0]?.dau),
        wau: readCount(snapshot[0]?.wau),
        mau: readCount(snapshot[0]?.mau),
      },
      series: points,
    };
  }
}
