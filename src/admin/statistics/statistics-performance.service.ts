import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  STATISTICS_DAY_MS,
  STATISTICS_GRANULARITY_BUCKET,
  STATISTICS_GRANULARITY_DAY,
  STATISTICS_GRANULARITY_HOUR,
  STATISTICS_PERFORMANCE_HOUR_MAX_RANGE_DAYS,
  STATISTICS_PERCENTILE_P50,
  STATISTICS_PERCENTILE_P95,
  STATISTICS_PERCENTILE_P99,
  STATISTICS_TARGET_AVERAGE_RESPONSE_MS,
  STATISTICS_TARGET_MIN_REQUESTS,
  STATISTICS_TOP_ROUTES_DEFAULT,
} from '../../constants/statistics-constants';
import { averageMs, percentOf, readCount, toIsoTimestamp } from './statistics-numbers';
import { estimatePercentileMs } from './statistics-percentiles';
import {
  STATISTICS_COVERAGE_REQUESTS_SQL,
  STATISTICS_REQUEST_BUCKET_SERIES_SQL,
  STATISTICS_REQUEST_SERIES_SQL,
  STATISTICS_REQUEST_TOTALS_SQL,
  STATISTICS_SLOW_ROUTES_SQL,
} from './statistics-queries';
import { resolveStatisticsRange, type ResolvedStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { toRangeBody, type StatisticsRangeBody } from './statistics-response';

type PerformanceQuery = StatisticsRangeInput & {
  granularity?: string;
  topRoutes?: number;
};

type PerformancePoint = {
  start: string | null;
  requests: number;
  averageResponseMs: number | null;
  maxMs: number;
  errors5xx: number;
};

type SlowRoute = {
  method: string;
  route: string;
  requests: number;
  averageResponseMs: number;
  maxMs: number;
  errors5xx: number;
};

export type PerformanceResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  coverage: { requestStatsSince: string | null };
  target: { averageResponseMs: number };
  summary: {
    requests: number;
    averageResponseMs: number | null;
    p50Ms: number | null;
    p95Ms: number | null;
    p99Ms: number | null;
    maxMs: number;
    shareOver2sPercent: number;
    peakInFlightRequests: number;
    peakDistinctUsers: number;
    errors4xx: number;
    errors5xx: number;
    errorRatePercent: number;
    met: boolean;
  };
  series: PerformancePoint[];
  slowestRoutes: SlowRoute[];
};

/**
 * Server response-time detail for one window.
 */
@Injectable()
export class StatisticsPerformanceService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Averages, percentiles, and the slowest route patterns. Organization filter is ignored.
   */
  async getPerformance(query: PerformanceQuery, now: Date = new Date()): Promise<PerformanceResponse> {
    const range = resolveStatisticsRange(query, now);
    const granularity = resolveGranularity(query.granularity, range.fromTs, range.toTs);
    const topRoutes = query.topRoutes ?? STATISTICS_TOP_ROUTES_DEFAULT;
    const instants = [range.fromTs.toISOString(), range.toTs.toISOString()];
    const seriesSql = granularity === STATISTICS_GRANULARITY_BUCKET
      ? STATISTICS_REQUEST_BUCKET_SERIES_SQL
      : STATISTICS_REQUEST_SERIES_SQL;
    const seriesParams = granularity === STATISTICS_GRANULARITY_BUCKET ? instants : [...instants, granularity];
    const [totals, series, slowRoutes, coverage] = await Promise.all([
      this.dataSource.query(STATISTICS_REQUEST_TOTALS_SQL, instants),
      this.dataSource.query(seriesSql, seriesParams),
      this.dataSource.query(STATISTICS_SLOW_ROUTES_SQL, [...instants, topRoutes]),
      this.dataSource.query(STATISTICS_COVERAGE_REQUESTS_SQL),
    ]);
    return buildPerformanceResponse(now, range, totals[0] ?? {}, series, slowRoutes, coverage[0]?.since);
  }
}

function buildPerformanceResponse(
  now: Date,
  range: ResolvedStatisticsRange,
  row: Record<string, unknown>,
  series: Array<Record<string, unknown>>,
  slowRoutes: Array<Record<string, unknown>>,
  requestStatsSince: unknown,
): PerformanceResponse {
  const requests = readCount(row.requests);
  const averageResponseMs = averageMs(readCount(row.total_duration_ms), requests);
  const histogram = readHistogram(row);
  const maxMs = readCount(row.max_duration_ms);
  return {
    generatedAt: now.toISOString(),
    range: toRangeBody({ ...range, organizationId: null }),
    coverage: { requestStatsSince: toIsoTimestamp(requestStatsSince) },
    target: { averageResponseMs: STATISTICS_TARGET_AVERAGE_RESPONSE_MS },
    summary: {
      requests,
      averageResponseMs,
      p50Ms: estimatePercentileMs(histogram, STATISTICS_PERCENTILE_P50, maxMs),
      p95Ms: estimatePercentileMs(histogram, STATISTICS_PERCENTILE_P95, maxMs),
      p99Ms: estimatePercentileMs(histogram, STATISTICS_PERCENTILE_P99, maxMs),
      maxMs,
      shareOver2sPercent: percentOf(histogram.gt2000, requests),
      peakInFlightRequests: readCount(row.peak_in_flight),
      peakDistinctUsers: readCount(row.peak_distinct_users),
      errors4xx: readCount(row.errors_4xx),
      errors5xx: readCount(row.errors_5xx),
      errorRatePercent: percentOf(readCount(row.errors_5xx), requests),
      met: averageResponseMs !== null
        && averageResponseMs <= STATISTICS_TARGET_AVERAGE_RESPONSE_MS
        && requests >= STATISTICS_TARGET_MIN_REQUESTS,
    },
    series: series.map((point) => ({
      start: toIsoTimestamp(point.period_start),
      requests: readCount(point.requests),
      averageResponseMs: averageMs(readCount(point.total_duration_ms), readCount(point.requests)),
      maxMs: readCount(point.max_duration_ms),
      errors5xx: readCount(point.errors_5xx),
    })),
    slowestRoutes: slowRoutes.map((route) => ({
      method: String(route.method ?? ''),
      route: String(route.route ?? ''),
      requests: readCount(route.requests),
      averageResponseMs: readCount(route.average_ms),
      maxMs: readCount(route.max_ms),
      errors5xx: readCount(route.errors_5xx),
    })),
  };
}

function resolveGranularity(requested: string | undefined, fromTs: Date, toTs: Date): string {
  if (requested === STATISTICS_GRANULARITY_BUCKET || requested === STATISTICS_GRANULARITY_HOUR || requested === STATISTICS_GRANULARITY_DAY) {
    return requested;
  }
  const rangeDays = (toTs.getTime() - fromTs.getTime()) / STATISTICS_DAY_MS;
  if (rangeDays > STATISTICS_PERFORMANCE_HOUR_MAX_RANGE_DAYS) {
    return STATISTICS_GRANULARITY_DAY;
  }
  return STATISTICS_GRANULARITY_HOUR;
}

function readHistogram(row: Record<string, unknown>) {
  return {
    le50: readCount(row.le_50),
    le100: readCount(row.le_100),
    le250: readCount(row.le_250),
    le500: readCount(row.le_500),
    le1000: readCount(row.le_1000),
    le2000: readCount(row.le_2000),
    gt2000: readCount(row.gt_2000),
  };
}
