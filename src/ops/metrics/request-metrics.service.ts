import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Cron, Interval } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { formatLogCalendarDate } from '../logs/log-calendar';
import {
  isStatisticsCollectorEnabled,
  readStatisticsRetentionDays,
  REQUEST_METRICS_BUCKET_MS,
  REQUEST_METRICS_DISTINCT_BUCKETS_KEPT,
  REQUEST_METRICS_DURATION_BOUNDS_MS,
  REQUEST_METRICS_FLUSH_BATCH_ROWS,
  REQUEST_METRICS_FLUSH_INTERVAL_MS,
  REQUEST_METRICS_MAX_PENDING_KEYS,
  REQUEST_METRICS_METHOD_MAX_LENGTH,
  REQUEST_METRICS_STATUS_CLASS_MAX,
  REQUEST_METRICS_STATUS_CLASS_MIN,
  STATISTICS_HTTP_STATUS_CLASS_DIVISOR,
  STATISTICS_PURGE_CRON,
  STATISTICS_TIMEZONE,
  STATISTICS_UNKNOWN_ORGANIZATION_ID,
  STATISTICS_UNKNOWN_ROLE,
} from '../../constants/statistics-constants';
import { shouldCollectRequest } from './request-metrics-filter';

export type RecordedRequest = {
  method: string;
  route: string;
  /** Original URL, including the query string. Used only to decide whether to keep the request. */
  requestUrl?: string;
  statusCode: number;
  durationMs: number;
  userId: number | null;
  organizationId: number | null;
  role: string | null;
  at: number;
};

type HttpDelta = {
  bucketStart: string;
  method: string;
  route: string;
  statusClass: number;
  requests: number;
  totalDurationMs: number;
  maxDurationMs: number;
  le50: number;
  le100: number;
  le250: number;
  le500: number;
  le1000: number;
  le2000: number;
  gt2000: number;
};

type ActivityDelta = {
  day: string;
  userId: number;
  organizationId: number;
  role: string;
  requestCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
};

type HistogramField = 'le50' | 'le100' | 'le250' | 'le500' | 'le1000' | 'le2000' | 'gt2000';

const HISTOGRAM_FIELDS: readonly HistogramField[] = ['le50', 'le100', 'le250', 'le500', 'le1000', 'le2000'];

const HTTP_COLUMNS = [
  'bucket_start',
  'method',
  'route',
  'status_class',
  'requests',
  'total_duration_ms',
  'max_duration_ms',
  'peak_in_flight',
  'distinct_users',
  'le_50',
  'le_100',
  'le_250',
  'le_500',
  'le_1000',
  'le_2000',
  'gt_2000',
] as const;

const ACTIVITY_COLUMNS = [
  'day',
  'user_id',
  'organization_id',
  'role',
  'request_count',
  'first_seen_at',
  'last_seen_at',
] as const;

const HTTP_CONFLICT = `
ON CONFLICT (bucket_start, method, route, status_class) DO UPDATE SET
  requests = analytics.http_request_stats.requests + EXCLUDED.requests,
  total_duration_ms = analytics.http_request_stats.total_duration_ms + EXCLUDED.total_duration_ms,
  max_duration_ms = GREATEST(analytics.http_request_stats.max_duration_ms, EXCLUDED.max_duration_ms),
  peak_in_flight = GREATEST(analytics.http_request_stats.peak_in_flight, EXCLUDED.peak_in_flight),
  distinct_users = GREATEST(analytics.http_request_stats.distinct_users, EXCLUDED.distinct_users),
  le_50 = analytics.http_request_stats.le_50 + EXCLUDED.le_50,
  le_100 = analytics.http_request_stats.le_100 + EXCLUDED.le_100,
  le_250 = analytics.http_request_stats.le_250 + EXCLUDED.le_250,
  le_500 = analytics.http_request_stats.le_500 + EXCLUDED.le_500,
  le_1000 = analytics.http_request_stats.le_1000 + EXCLUDED.le_1000,
  le_2000 = analytics.http_request_stats.le_2000 + EXCLUDED.le_2000,
  gt_2000 = analytics.http_request_stats.gt_2000 + EXCLUDED.gt_2000
`.trim();

const ACTIVITY_CONFLICT = `
ON CONFLICT (day, user_id, organization_id, role) DO UPDATE SET
  request_count = analytics.user_daily_activity.request_count + EXCLUDED.request_count,
  first_seen_at = LEAST(analytics.user_daily_activity.first_seen_at, EXCLUDED.first_seen_at),
  last_seen_at = GREATEST(analytics.user_daily_activity.last_seen_at, EXCLUDED.last_seen_at)
`.trim();

export type CollectorState = {
  enabled: boolean;
  since: string | null;
  lastFlushAt: string | null;
  lastFlushError: string | null;
  pendingKeys: number;
};

type CollectorMemory = {
  lastFlushAt: string | null;
  lastFlushError: string | null;
  hasReportedPendingCap: boolean;
  sinceCache: string | null | undefined;
};

/**
 * In-memory request counters flushed to `analytics.http_request_stats` and `analytics.user_daily_activity`.
 * The request path never waits on the database.
 */
@Injectable()
export class RequestMetricsService implements OnApplicationShutdown {
  private readonly logger = new Logger(RequestMetricsService.name);
  private readonly httpRows = new Map<string, HttpDelta>();
  private readonly activityRows = new Map<string, ActivityDelta>();
  private readonly usersByBucket = new Map<string, Set<number>>();
  private readonly peakByBucket = new Map<string, number>();
  private inFlight = 0;
  private readonly status: CollectorMemory = {
    lastFlushAt: null,
    lastFlushError: null,
    hasReportedPendingCap: false,
    sinceCache: undefined,
  };
  private flushChain: Promise<void> = Promise.resolve();

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Counts one request that has entered the process.
   */
  requestStarted(now: number): void {
    if (!isStatisticsCollectorEnabled()) {
      return;
    }
    this.inFlight += 1;
    const bucketStart = new Date(alignBucket(now)).toISOString();
    const previous = this.peakByBucket.get(bucketStart) ?? 0;
    if (this.inFlight > previous) {
      this.peakByBucket.set(bucketStart, this.inFlight);
    }
  }

  /**
   * Counts one request that has left the process. Extra calls do not drive the counter below zero.
   */
  requestFinished(): void {
    if (!isStatisticsCollectorEnabled()) {
      return;
    }
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  /**
   * Adds one finished request to the pending aggregates. Skipped traffic is ignored.
   */
  recordRequest(input: RecordedRequest): void {
    if (!isStatisticsCollectorEnabled()) {
      return;
    }
    const skipTarget = input.requestUrl && input.requestUrl.length > 0 ? input.requestUrl : input.route;
    if (!shouldCollectRequest(input.method, skipTarget)) {
      return;
    }
    const statusClass = Math.floor(input.statusCode / STATISTICS_HTTP_STATUS_CLASS_DIVISOR);
    if (statusClass < REQUEST_METRICS_STATUS_CLASS_MIN || statusClass > REQUEST_METRICS_STATUS_CLASS_MAX) {
      return;
    }
    const durationMs = Math.max(0, Math.round(input.durationMs));
    const bucketStart = new Date(alignBucket(input.at)).toISOString();
    const method = input.method.slice(0, REQUEST_METRICS_METHOD_MAX_LENGTH);
    const key = `${bucketStart}|${method}|${input.route}|${statusClass}`;
    const activityKey = activityKeyFor(input);
    if (!this.canStore(key, activityKey)) {
      return;
    }
    const row = this.httpRows.get(key) ?? emptyHttpDelta(bucketStart, method, input.route, statusClass);
    row.requests += 1;
    row.totalDurationMs += durationMs;
    if (durationMs > row.maxDurationMs) {
      row.maxDurationMs = durationMs;
    }
    row[histogramField(durationMs)] += 1;
    this.httpRows.set(key, row);
    this.rememberUser(bucketStart, input.userId);
    this.rememberActivity(input);
  }

  private canStore(httpKey: string, activityKey: string | null): boolean {
    const httpIsNew = !this.httpRows.has(httpKey);
    const activityIsNew = activityKey !== null && !this.activityRows.has(activityKey);
    let addedKeys = 0;
    if (httpIsNew) {
      addedKeys += 1;
    }
    if (activityIsNew) {
      addedKeys += 1;
    }
    if (this.httpRows.size + this.activityRows.size + addedKeys <= REQUEST_METRICS_MAX_PENDING_KEYS) {
      return true;
    }
    if (!this.status.hasReportedPendingCap) {
      this.status.hasReportedPendingCap = true;
      this.logger.error(
        `Statistics collector is holding ${REQUEST_METRICS_MAX_PENDING_KEYS} unsaved keys. New keys wait until a flush succeeds.`,
      );
    }
    return false;
  }

  /**
   * Writes pending rows. Safe to call from the timer, shutdown, and tests.
   */
  flush(): Promise<void> {
    this.flushChain = this.flushChain.then(() => this.flushPending());
    return this.flushChain;
  }

  /**
   * Collector health for the system statistics endpoint.
   */
  async getCollectorState(): Promise<CollectorState> {
    return {
      enabled: isStatisticsCollectorEnabled(),
      since: await this.readSince(),
      lastFlushAt: this.status.lastFlushAt,
      lastFlushError: this.status.lastFlushError,
      pendingKeys: this.httpRows.size + this.activityRows.size,
    };
  }

  /**
   * Deletes collector rows older than the retention window.
   */
  @Cron(STATISTICS_PURGE_CRON, { timeZone: STATISTICS_TIMEZONE })
  async purgeExpired(): Promise<void> {
    const retentionDays = readStatisticsRetentionDays();
    await this.dataSource.query(
      'DELETE FROM analytics.http_request_stats WHERE bucket_start < NOW() - make_interval(days => $1)',
      [retentionDays],
    );
    await this.dataSource.query(
      'DELETE FROM analytics.user_daily_activity WHERE day < (NOW() - make_interval(days => $1))::date',
      [retentionDays],
    );
  }

  /**
   * Flushes on process shutdown so the last half minute is not lost.
   */
  async onApplicationShutdown(): Promise<void> {
    await this.flush();
  }

  @Interval(REQUEST_METRICS_FLUSH_INTERVAL_MS)
  async flushOnInterval(): Promise<void> {
    await this.flush();
  }

  private async flushPending(): Promise<void> {
    if (!isStatisticsCollectorEnabled()) {
      return;
    }
    const httpSnapshot = new Map(this.httpRows);
    const activitySnapshot = new Map(this.activityRows);
    this.httpRows.clear();
    this.activityRows.clear();
    if (httpSnapshot.size === 0 && activitySnapshot.size === 0) {
      this.status.lastFlushAt = new Date().toISOString();
      this.status.hasReportedPendingCap = false;
      this.status.sinceCache = undefined;
      return;
    }
    try {
      await this.dataSource.transaction(async (manager) => {
        await writeBatches(manager, 'analytics.http_request_stats', HTTP_COLUMNS, httpValues(httpSnapshot, (bucket) => this.peakInFlight(bucket), (bucket) => this.distinctUsers(bucket)), HTTP_CONFLICT);
        await writeBatches(manager, 'analytics.user_daily_activity', ACTIVITY_COLUMNS, activityValues(activitySnapshot), ACTIVITY_CONFLICT);
      });
      this.status.lastFlushAt = new Date().toISOString();
      this.status.lastFlushError = null;
      this.status.hasReportedPendingCap = false;
      this.status.sinceCache = undefined;
      this.pruneBuckets(Date.now());
    } catch (err: unknown) {
      this.mergeHttp(httpSnapshot);
      this.mergeActivity(activitySnapshot);
      this.status.lastFlushError = err instanceof Error ? err.message : String(err);
      this.logger.error(`Statistics flush failed. Pending counts were kept: ${this.status.lastFlushError}`);
    }
  }

  private rememberUser(bucketStart: string, userId: number | null): void {
    if (userId === null) {
      return;
    }
    const users = this.usersByBucket.get(bucketStart) ?? new Set<number>();
    users.add(userId);
    this.usersByBucket.set(bucketStart, users);
  }

  private rememberActivity(input: RecordedRequest): void {
    if (input.userId === null) {
      return;
    }
    const day = formatLogCalendarDate(new Date(input.at));
    const organizationId = input.organizationId ?? STATISTICS_UNKNOWN_ORGANIZATION_ID;
    const role = input.role ?? STATISTICS_UNKNOWN_ROLE;
    const seenAt = new Date(input.at).toISOString();
    const key = `${day}|${input.userId}|${organizationId}|${role}`;
    const existing = this.activityRows.get(key);
    if (!existing) {
      this.activityRows.set(key, {
        day,
        userId: input.userId,
        organizationId,
        role,
        requestCount: 1,
        firstSeenAt: seenAt,
        lastSeenAt: seenAt,
      });
      return;
    }
    existing.requestCount += 1;
    if (seenAt < existing.firstSeenAt) {
      existing.firstSeenAt = seenAt;
    }
    if (seenAt > existing.lastSeenAt) {
      existing.lastSeenAt = seenAt;
    }
  }

  private mergeHttp(snapshot: Map<string, HttpDelta>): void {
    for (const [key, row] of snapshot) {
      const current = this.httpRows.get(key);
      if (!current) {
        this.httpRows.set(key, row);
        continue;
      }
      current.requests += row.requests;
      current.totalDurationMs += row.totalDurationMs;
      current.maxDurationMs = Math.max(current.maxDurationMs, row.maxDurationMs);
      current.le50 += row.le50;
      current.le100 += row.le100;
      current.le250 += row.le250;
      current.le500 += row.le500;
      current.le1000 += row.le1000;
      current.le2000 += row.le2000;
      current.gt2000 += row.gt2000;
    }
  }

  private mergeActivity(snapshot: Map<string, ActivityDelta>): void {
    for (const [key, row] of snapshot) {
      const current = this.activityRows.get(key);
      if (!current) {
        this.activityRows.set(key, row);
        continue;
      }
      current.requestCount += row.requestCount;
      if (row.firstSeenAt < current.firstSeenAt) {
        current.firstSeenAt = row.firstSeenAt;
      }
      if (row.lastSeenAt > current.lastSeenAt) {
        current.lastSeenAt = row.lastSeenAt;
      }
    }
  }

  private pruneBuckets(now: number): void {
    const cutoff = now - REQUEST_METRICS_DISTINCT_BUCKETS_KEPT * REQUEST_METRICS_BUCKET_MS;
    for (const bucketStart of this.usersByBucket.keys()) {
      if (Date.parse(bucketStart) < cutoff) {
        this.usersByBucket.delete(bucketStart);
        this.peakByBucket.delete(bucketStart);
      }
    }
  }

  private async readSince(): Promise<string | null> {
    if (this.status.sinceCache !== undefined) {
      return this.status.sinceCache;
    }
    try {
      const rows: Array<{ since: Date | string | null }> = await this.dataSource.query(
        'SELECT MIN(bucket_start) AS since FROM analytics.http_request_stats',
      );
      const since = rows[0]?.since;
      this.status.sinceCache = since == null ? null : new Date(since).toISOString();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Statistics collector could not read the earliest bucket: ${message}`);
      this.status.sinceCache = null;
      return null;
    }
    return this.status.sinceCache;
  }

  private distinctUsers(bucketStart: string): number {
    return this.usersByBucket.get(bucketStart)?.size ?? 0;
  }

  private peakInFlight(bucketStart: string): number {
    return this.peakByBucket.get(bucketStart) ?? 0;
  }
}

function activityKeyFor(input: RecordedRequest): string | null {
  if (input.userId === null) {
    return null;
  }
  const day = formatLogCalendarDate(new Date(input.at));
  const organizationId = input.organizationId ?? STATISTICS_UNKNOWN_ORGANIZATION_ID;
  const role = input.role ?? STATISTICS_UNKNOWN_ROLE;
  return `${day}|${input.userId}|${organizationId}|${role}`;
}

function alignBucket(now: number): number {
  return Math.floor(now / REQUEST_METRICS_BUCKET_MS) * REQUEST_METRICS_BUCKET_MS;
}

function histogramField(durationMs: number): HistogramField {
  for (let index = 0; index < REQUEST_METRICS_DURATION_BOUNDS_MS.length; index += 1) {
    if (durationMs <= REQUEST_METRICS_DURATION_BOUNDS_MS[index]) {
      return HISTOGRAM_FIELDS[index];
    }
  }
  return 'gt2000';
}

function emptyHttpDelta(bucketStart: string, method: string, route: string, statusClass: number): HttpDelta {
  return {
    bucketStart,
    method,
    route,
    statusClass,
    requests: 0,
    totalDurationMs: 0,
    maxDurationMs: 0,
    le50: 0,
    le100: 0,
    le250: 0,
    le500: 0,
    le1000: 0,
    le2000: 0,
    gt2000: 0,
  };
}

function httpValues(
  rows: Map<string, HttpDelta>,
  peakInFlight: (bucketStart: string) => number,
  distinctUsers: (bucketStart: string) => number,
): unknown[][] {
  return [...rows.values()].map((row) => [
    row.bucketStart,
    row.method,
    row.route,
    row.statusClass,
    row.requests,
    row.totalDurationMs,
    row.maxDurationMs,
    peakInFlight(row.bucketStart),
    distinctUsers(row.bucketStart),
    row.le50,
    row.le100,
    row.le250,
    row.le500,
    row.le1000,
    row.le2000,
    row.gt2000,
  ]);
}

function activityValues(rows: Map<string, ActivityDelta>): unknown[][] {
  return [...rows.values()].map((row) => [
    row.day,
    row.userId,
    row.organizationId,
    row.role,
    row.requestCount,
    row.firstSeenAt,
    row.lastSeenAt,
  ]);
}

type Queryable = { query: (sql: string, params: unknown[]) => Promise<unknown> };

async function writeBatches(
  manager: Queryable,
  table: string,
  columns: readonly string[],
  rows: unknown[][],
  conflict: string,
): Promise<void> {
  for (let offset = 0; offset < rows.length; offset += REQUEST_METRICS_FLUSH_BATCH_ROWS) {
    const batch = rows.slice(offset, offset + REQUEST_METRICS_FLUSH_BATCH_ROWS);
    const { sql, params } = buildInsert(table, columns, batch, conflict);
    await manager.query(sql, params);
  }
}

function buildInsert(
  table: string,
  columns: readonly string[],
  rows: unknown[][],
  conflict: string,
): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const groups = rows.map((row) => {
    const placeholders = row.map((value) => {
      params.push(value);
      return `$${params.length}`;
    });
    return `(${placeholders.join(', ')})`;
  });
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${groups.join(', ')} ${conflict}`,
    params,
  };
}
