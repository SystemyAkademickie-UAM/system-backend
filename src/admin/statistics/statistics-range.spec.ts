import { BadRequestException } from '@nestjs/common';

import {
  STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER,
  STATISTICS_ERROR_FROM_AFTER_TO,
  STATISTICS_ERROR_RANGE_TOO_LONG,
  STATISTICS_ERROR_SEMESTER_WITH_RANGE,
} from '../../constants/statistics-constants';
import { resolveStatisticsRange, warsawStartOfDay } from './statistics-range';

describe('resolveStatisticsRange', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');

  it('converts Warsaw midnights across the daylight-saving change', () => {
    expect(warsawStartOfDay('2026-10-01').toISOString()).toBe('2026-09-30T22:00:00.000Z');
    expect(warsawStartOfDay('2026-10-25').toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(warsawStartOfDay('2027-03-28').toISOString()).toBe('2027-03-27T23:00:00.000Z');
  });

  it('uses the winter semester through the supplied instant', () => {
    const actual = resolveStatisticsRange({ semester: '2026Z' }, now);

    expect(actual.fromTs.toISOString()).toBe('2026-09-30T22:00:00.000Z');
    expect(actual.toTs.toISOString()).toBe(now.toISOString());
    expect(actual.semester).toBe('2026Z');
    expect(actual.fromDay).toBe('2026-10-01');
  });

  it('uses the default semester when the caller asks for it and no window is present', () => {
    const actual = resolveStatisticsRange({}, now, { defaultSemester: STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER });

    expect(actual.semester).toBe(STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER);
  });

  it('rejects a semester combined with from or to', () => {
    expect(() => resolveStatisticsRange({ semester: '2026Z', from: '2026-10-01' }, now)).toThrow(BadRequestException);
    try {
      resolveStatisticsRange({ semester: '2026Z', from: '2026-10-01' }, now);
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as { message: string[] };
      expect(body.message).toEqual([STATISTICS_ERROR_SEMESTER_WITH_RANGE]);
    }
  });

  it('rejects an end that is before the start', () => {
    try {
      resolveStatisticsRange({ from: '2026-12-02', to: '2026-12-01' }, now);
      throw new Error('expected a bad request');
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as { message: string[] };
      expect(body.message).toEqual([STATISTICS_ERROR_FROM_AFTER_TO]);
    }
  });

  it('rejects a window longer than 400 days', () => {
    try {
      resolveStatisticsRange({ from: '2025-01-01', to: '2026-12-01' }, now);
      throw new Error('expected a bad request');
    } catch (err) {
      const body = (err as BadRequestException).getResponse() as { message: string[] };
      expect(body.message).toEqual([STATISTICS_ERROR_RANGE_TOO_LONG]);
    }
  });

  it('treats a bare end date as the end of that Warsaw day', () => {
    const actual = resolveStatisticsRange({ from: '2026-12-01', to: '2026-12-01' }, now);

    expect(actual.fromTs.toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(actual.toTs.toISOString()).toBe('2026-12-01T23:00:00.000Z');
    expect(actual.fromDay).toBe('2026-12-01');
    expect(actual.toDay).toBe('2026-12-01');
  });
});
