import { PRODUCTION_LOG_TIMEZONE } from './production-log-constants';

/** Controller path under the global `api` prefix. */
export const STATISTICS_BASE_PATH = 'admin/statistics';

/** Calendar zone for statistics days and semesters. */
export const STATISTICS_TIMEZONE = PRODUCTION_LOG_TIMEZONE;

/**
 * Zone of `timestamp without time zone` values written by the API.
 * PostgreSQL stores the UTC clock time, so a calendar day must be shifted to Warsaw before `::date`.
 */
export const STATISTICS_STORED_TIMESTAMP_ZONE = 'UTC';

/** Width of one request-timing bucket. */
export const REQUEST_METRICS_BUCKET_MS = 300_000;

/** How often the in-memory collector writes to PostgreSQL. */
export const REQUEST_METRICS_FLUSH_INTERVAL_MS = 30_000;

/** Exclusive histogram edges in milliseconds. A value equal to the edge stays in that bucket. */
export const REQUEST_METRICS_DURATION_BOUNDS_MS = [50, 100, 250, 500, 1000, 2000] as const;

/** Cap on unsaved aggregate keys. New keys wait at this cap. A failed flush keeps the keys. */
export const REQUEST_METRICS_MAX_PENDING_KEYS = 5000;

export const REQUEST_METRICS_ROUTE_MAX_LENGTH = 200;

export const REQUEST_METRICS_METHOD_MAX_LENGTH = 10;

export const REQUEST_METRICS_UNMATCHED_ROUTE = 'unmatched';

export const REQUEST_METRICS_FLUSH_BATCH_ROWS = 200;

/** How many 5-minute buckets keep their in-memory distinct-user sets. */
export const REQUEST_METRICS_DISTINCT_BUCKETS_KEPT = 2;

export const REQUEST_METRICS_STATUS_CLASS_MIN = 1;

export const REQUEST_METRICS_STATUS_CLASS_MAX = 5;

export const REQUEST_METRICS_SKIPPED_METHOD = 'OPTIONS';

export const STATISTICS_HTTP_STATUS_CLASS_DIVISOR = 100;

export const STATISTICS_COLLECTOR_ENABLED_ENV = 'STATISTICS_COLLECTOR_ENABLED';

export const STATISTICS_RETENTION_DAYS_ENV = 'STATISTICS_RETENTION_DAYS';

export const STATISTICS_RETENTION_DAYS_DEFAULT = 400;

/** Daily purge of collector tables, 03:15 Europe/Warsaw. */
export const STATISTICS_PURGE_CRON = '15 3 * * *';

export const STATISTICS_TARGET_UNIQUE_USERS = 50;

export const STATISTICS_TARGET_AVERAGE_RESPONSE_MS = 2000;

export const STATISTICS_TARGET_CONCURRENT_USERS = 100;

export const STATISTICS_TARGET_MIN_REQUESTS = 100;

export const STATISTICS_TARGET_GROUPS_PER_TEACHER = 2;

export const STATISTICS_TARGET_TEACHERS = 1;

export const STATISTICS_MIN_STUDENTS_DEFAULT = 1;

export const STATISTICS_MIN_STUDENTS_QUERY_MAX = 100_000;

export const STATISTICS_MAX_RANGE_DAYS = 400;

export const STATISTICS_DEFAULT_RANGE_DAYS = 30;

/** Days in the week and month windows for DAU / WAU / MAU. */
export const STATISTICS_WEEK_DAYS = 7;

export const STATISTICS_MONTH_DAYS = 30;

export const STATISTICS_DAY_MS = 24 * 60 * 60 * 1000;

export const STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER = '2026Z';

export const STATISTICS_SEMESTER_PATTERN = /^\d{4}[ZL]$/;

export const STATISTICS_WINTER_CODE = 'Z';

export const STATISTICS_SUMMER_CODE = 'L';

export const STATISTICS_WINTER_START_MONTH = 10;

export const STATISTICS_WINTER_START_DAY = 1;

export const STATISTICS_SUMMER_START_MONTH = 3;

export const STATISTICS_SUMMER_START_DAY = 1;

export const STATISTICS_SUMMER_END_MONTH = 10;

export const STATISTICS_PERFORMANCE_HOUR_MAX_RANGE_DAYS = 7;

export const STATISTICS_GRANULARITY_BUCKET = 'bucket';

export const STATISTICS_GRANULARITY_HOUR = 'hour';

export const STATISTICS_GRANULARITY_DAY = 'day';

export const STATISTICS_TOP_ROUTES_DEFAULT = 10;

export const STATISTICS_TOP_ROUTES_MIN = 1;

export const STATISTICS_TOP_ROUTES_MAX = 50;

export const STATISTICS_SLOW_ROUTE_MIN_REQUESTS = 20;

export const STATISTICS_PERCENTILE_P50 = 0.5;

export const STATISTICS_PERCENTILE_P95 = 0.95;

export const STATISTICS_PERCENTILE_P99 = 0.99;

export const STATISTICS_PAGE_LIMIT_DEFAULT = 50;

export const STATISTICS_PAGE_LIMIT_MAX = 100;

export const STATISTICS_ORGANIZATIONS_LIMIT_DEFAULT = 20;

export const STATISTICS_SORT_ACTIVE_USERS = 'activeUsers';

export const STATISTICS_SORT_NAME = 'name';

export const STATISTICS_SORT_STUDENTS = 'students';

export const STATISTICS_SORT_GROUPS = 'groups';

export const STATISTICS_ORDER_ASC = 'asc';

export const STATISTICS_ORDER_DESC = 'desc';

export const STATISTICS_ADOPTION_TEACHER_PREVIEW_LIMIT = 5;

export const STATISTICS_BUCKET_MINUTES = 5;

export const STATISTICS_TENTHS = 10;

export const STATISTICS_PERCENT_SCALE = 100;

export const STATISTICS_MS_PER_SECOND = 1000;

export const STATISTICS_MINUTE_MS = 60_000;

export const STATISTICS_DATE_PAD_WIDTH = 2;

/** Some Intl formatters report midnight as hour 24. */
export const STATISTICS_HOUR_AT_END_OF_DAY = 24;

export const STATISTICS_ERROR_SEMESTER_WITH_RANGE = 'semester cannot be combined with from/to';

export const STATISTICS_ERROR_FROM_AFTER_TO = 'from must not be after to';

export const STATISTICS_ERROR_RANGE_TOO_LONG = `range cannot exceed ${STATISTICS_MAX_RANGE_DAYS} days`;

export const STATISTICS_ERROR_INVALID_FROM = 'from is not a valid date';

export const STATISTICS_ERROR_INVALID_TO = 'to is not a valid date';

export const STATISTICS_ERROR_INVALID_SEMESTER = 'semester must look like 2026Z or 2026L';

export const STATISTICS_PERFORMANCE_NOTE =
  'Średnia czasu odpowiedzi serwera (od wejścia żądania do wysłania odpowiedzi), bez sieci i nginx.';

export const STATISTICS_SIGN_IN_KIND = 'signed_in';

export const STATISTICS_UNKNOWN_ORGANIZATION_ID = 0;

export const STATISTICS_UNKNOWN_ROLE = '';

export const STATISTICS_QUERY_INSTANT_PATTERN =
  /^(\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)$/;

export const STATISTICS_BARE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Collector is on unless `STATISTICS_COLLECTOR_ENABLED` is the string `false`.
 */
export function isStatisticsCollectorEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env[STATISTICS_COLLECTOR_ENABLED_ENV];
  if (raw === undefined || raw.trim() === '') {
    return true;
  }
  return raw.trim().toLowerCase() !== 'false';
}

/**
 * Retention for the collector tables. Non-numeric values fall back to the default.
 */
export function readStatisticsRetentionDays(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[STATISTICS_RETENTION_DAYS_ENV];
  if (raw === undefined || raw.trim() === '') {
    return STATISTICS_RETENTION_DAYS_DEFAULT;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return STATISTICS_RETENTION_DAYS_DEFAULT;
  }
  return parsed;
}
