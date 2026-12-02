import { STATISTICS_PERCENT_SCALE, STATISTICS_TENTHS } from '../../constants/statistics-constants';

/**
 * Reads a PostgreSQL integer or bigint that node-pg may return as a string.
 */
export function readCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

/**
 * Reads a nullable number. Null stays null.
 */
export function readNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = readCount(value);
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return parsed;
  }
  return null;
}

/**
 * ISO-8601 UTC timestamp, or null when the database value is empty.
 */
export function toIsoTimestamp(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
}

/**
 * `YYYY-MM-DD` from a date column. Date objects are read as UTC calendar days.
 */
export function toDateOnly(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Percent with one decimal. Zero when the denominator is zero.
 */
export function percentOf(part: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.round((part / total) * STATISTICS_PERCENT_SCALE * STATISTICS_TENTHS) / STATISTICS_TENTHS;
}

/**
 * Average milliseconds with one decimal, or null when there are no requests.
 */
export function averageMs(totalDurationMs: number, requests: number): number | null {
  if (requests <= 0) {
    return null;
  }
  return Math.round((totalDurationMs / requests) * STATISTICS_TENTHS) / STATISTICS_TENTHS;
}

/**
 * Reads a PostgreSQL boolean that may arrive as a boolean or `t`/`f`.
 */
export function readFlag(value: unknown): boolean {
  return value === true || value === 't' || value === 'true' || value === 1;
}
