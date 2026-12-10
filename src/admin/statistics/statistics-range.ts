import { BadRequestException } from '@nestjs/common';

import { addLogCalendarDays, formatLogCalendarDate } from '../../ops/logs/log-calendar';
import {
  STATISTICS_BARE_DATE_PATTERN,
  STATISTICS_DATE_PAD_WIDTH,
  STATISTICS_DAY_MS,
  STATISTICS_DEFAULT_RANGE_DAYS,
  STATISTICS_ERROR_FROM_AFTER_TO,
  STATISTICS_ERROR_INVALID_FROM,
  STATISTICS_ERROR_INVALID_SEMESTER,
  STATISTICS_ERROR_INVALID_TO,
  STATISTICS_ERROR_RANGE_TOO_LONG,
  STATISTICS_ERROR_SEMESTER_WITH_RANGE,
  STATISTICS_HOUR_AT_END_OF_DAY,
  STATISTICS_MAX_RANGE_DAYS,
  STATISTICS_MINUTE_MS,
  STATISTICS_SEMESTER_PATTERN,
  STATISTICS_SUMMER_CODE,
  STATISTICS_SUMMER_END_MONTH,
  STATISTICS_SUMMER_START_DAY,
  STATISTICS_SUMMER_START_MONTH,
  STATISTICS_TIMEZONE,
  STATISTICS_WINTER_CODE,
  STATISTICS_WINTER_START_DAY,
  STATISTICS_WINTER_START_MONTH,
} from '../../constants/statistics-constants';

export type StatisticsRangeInput = {
  from?: string;
  to?: string;
  semester?: string;
  organizationId?: number;
};

export type ResolvedStatisticsRange = {
  fromTs: Date;
  toTs: Date;
  fromDay: string;
  toDay: string;
  semester: string | null;
  organizationId: number | null;
};

type RangeOptions = {
  defaultSemester?: string;
};

const PAD_WIDTH = STATISTICS_DATE_PAD_WIDTH;

/**
 * Turns `from` / `to` / `semester` into a half-open instant window and Warsaw calendar days.
 * A bare date starts at Warsaw midnight. A bare `to` date includes that whole day.
 */
export function resolveStatisticsRange(
  query: StatisticsRangeInput,
  now: Date,
  options: RangeOptions = {},
): ResolvedStatisticsRange {
  const hasSemester = hasText(query.semester);
  const hasFrom = hasText(query.from);
  const hasTo = hasText(query.to);
  if (hasSemester && (hasFrom || hasTo)) {
    throw new BadRequestException([STATISTICS_ERROR_SEMESTER_WITH_RANGE]);
  }
  if (!hasSemester && !hasFrom && !hasTo && options.defaultSemester) {
    return resolveStatisticsRange({ ...query, semester: options.defaultSemester }, now);
  }
  const window = resolveWindow(query, now, hasSemester, hasFrom, hasTo);
  if ((hasFrom || hasTo) && window.fromTs.getTime() >= window.toTs.getTime()) {
    throw new BadRequestException([STATISTICS_ERROR_FROM_AFTER_TO]);
  }
  if (window.fromTs.getTime() > window.toTs.getTime()) {
    throw new BadRequestException([STATISTICS_ERROR_FROM_AFTER_TO]);
  }
  const fromDay = formatLogCalendarDate(window.fromTs);
  const toDay = window.fromTs.getTime() === window.toTs.getTime()
    ? fromDay
    : formatLogCalendarDate(new Date(window.toTs.getTime() - 1));
  if (fromDay > toDay) {
    throw new BadRequestException([STATISTICS_ERROR_FROM_AFTER_TO]);
  }
  if (countCalendarDays(fromDay, toDay) > STATISTICS_MAX_RANGE_DAYS) {
    throw new BadRequestException([STATISTICS_ERROR_RANGE_TOO_LONG]);
  }
  return {
    fromTs: window.fromTs,
    toTs: window.toTs,
    fromDay,
    toDay,
    semester: window.semester,
    organizationId: query.organizationId ?? null,
  };
}

/**
 * Warsaw midnight for a `YYYY-MM-DD` calendar day, as a UTC instant.
 */
export function warsawStartOfDay(calendarDate: string): Date {
  const [year, month, day] = calendarDate.split('-').map((part) => Number.parseInt(part, 10));
  return warsawWallTimeToUtc(year, month, day, 0, 0, 0);
}

function resolveWindow(
  query: StatisticsRangeInput,
  now: Date,
  hasSemester: boolean,
  hasFrom: boolean,
  hasTo: boolean,
): { fromTs: Date; toTs: Date; semester: string | null } {
  if (hasSemester) {
    const semester = query.semester ?? '';
    const bounds = semesterBounds(semester);
    const clippedEnd = bounds.to.getTime() < now.getTime() ? bounds.to : now;
    const toTs = clippedEnd.getTime() < bounds.from.getTime() ? bounds.from : clippedEnd;
    return { fromTs: bounds.from, toTs, semester };
  }
  if (!hasFrom && !hasTo) {
    return {
      fromTs: new Date(now.getTime() - STATISTICS_DEFAULT_RANGE_DAYS * STATISTICS_DAY_MS),
      toTs: now,
      semester: null,
    };
  }
  const toTs = hasTo ? parseQueryInstant(query.to ?? '', false) : now;
  const fromTs = hasFrom
    ? parseQueryInstant(query.from ?? '', true)
    : new Date(toTs.getTime() - STATISTICS_DEFAULT_RANGE_DAYS * STATISTICS_DAY_MS);
  return { fromTs, toTs, semester: null };
}

function semesterBounds(semester: string): { from: Date; to: Date } {
  if (!STATISTICS_SEMESTER_PATTERN.test(semester)) {
    throw new BadRequestException([STATISTICS_ERROR_INVALID_SEMESTER]);
  }
  const year = Number.parseInt(semester.slice(0, 4), 10);
  const code = semester.slice(4);
  if (code === STATISTICS_WINTER_CODE) {
    return {
      from: warsawStartOfDay(calendarDate(year, STATISTICS_WINTER_START_MONTH, STATISTICS_WINTER_START_DAY)),
      to: warsawStartOfDay(calendarDate(year + 1, STATISTICS_SUMMER_START_MONTH, STATISTICS_SUMMER_START_DAY)),
    };
  }
  if (code === STATISTICS_SUMMER_CODE) {
    return {
      from: warsawStartOfDay(calendarDate(year, STATISTICS_SUMMER_START_MONTH, STATISTICS_SUMMER_START_DAY)),
      to: warsawStartOfDay(calendarDate(year, STATISTICS_SUMMER_END_MONTH, STATISTICS_SUMMER_START_DAY)),
    };
  }
  throw new BadRequestException([STATISTICS_ERROR_INVALID_SEMESTER]);
}

function parseQueryInstant(value: string, isStart: boolean): Date {
  if (STATISTICS_BARE_DATE_PATTERN.test(value)) {
    if (isStart) {
      return warsawStartOfDay(value);
    }
    return warsawStartOfDay(addLogCalendarDays(value, 1));
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException([isStart ? STATISTICS_ERROR_INVALID_FROM : STATISTICS_ERROR_INVALID_TO]);
  }
  return parsed;
}

function warsawWallTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, second: number): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMinutes = readWarsawOffsetMinutes(new Date(utcGuess));
  const corrected = new Date(utcGuess - offsetMinutes * STATISTICS_MINUTE_MS);
  const offsetAfter = readWarsawOffsetMinutes(corrected);
  if (offsetAfter === offsetMinutes) {
    return corrected;
  }
  return new Date(utcGuess - offsetAfter * STATISTICS_MINUTE_MS);
}

function readWarsawOffsetMinutes(instant: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: STATISTICS_TIMEZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const year = Number(readPart(parts, 'year'));
  const month = Number(readPart(parts, 'month'));
  const day = Number(readPart(parts, 'day'));
  let hour = Number(readPart(parts, 'hour'));
  const minute = Number(readPart(parts, 'minute'));
  const second = Number(readPart(parts, 'second'));
  if (hour === STATISTICS_HOUR_AT_END_OF_DAY) {
    hour = 0;
  }
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return Math.round((wallAsUtc - instant.getTime()) / STATISTICS_MINUTE_MS);
}

function readPart(parts: Intl.DateTimeFormatPart[], type: string): string {
  return parts.find((part) => part.type === type)?.value ?? '0';
}

function calendarDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(PAD_WIDTH, '0')}-${String(day).padStart(PAD_WIDTH, '0')}`;
}

function countCalendarDays(fromDay: string, toDay: string): number {
  const from = Date.parse(`${fromDay}T00:00:00Z`);
  const to = Date.parse(`${toDay}T00:00:00Z`);
  return Math.round((to - from) / STATISTICS_DAY_MS) + 1;
}

function hasText(value: string | undefined): boolean {
  return value !== undefined && value.trim() !== '';
}
