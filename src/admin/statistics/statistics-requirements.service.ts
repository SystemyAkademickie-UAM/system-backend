import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

import {
  STATISTICS_ADOPTION_TEACHER_PREVIEW_LIMIT,
  STATISTICS_BUCKET_MINUTES,
  STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER,
  STATISTICS_MIN_STUDENTS_DEFAULT,
  STATISTICS_MS_PER_SECOND,
  STATISTICS_PERFORMANCE_NOTE,
  STATISTICS_PERCENTILE_P95,
  STATISTICS_TARGET_AVERAGE_RESPONSE_MS,
  STATISTICS_TARGET_CONCURRENT_USERS,
  STATISTICS_TARGET_GROUPS_PER_TEACHER,
  STATISTICS_TARGET_MIN_REQUESTS,
  STATISTICS_TARGET_TEACHERS,
  STATISTICS_TARGET_UNIQUE_USERS,
} from '../../constants/statistics-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
} from '../../constants/role-name-constants';
import { readDomainStatus } from './statistics-domain';
import { averageMs, percentOf, readCount, toDateOnly, toIsoTimestamp } from './statistics-numbers';
import { estimatePercentileMs } from './statistics-percentiles';
import {
  STATISTICS_COVERAGE_ACTIVITY_SQL,
  STATISTICS_COVERAGE_REQUESTS_SQL,
  STATISTICS_COVERAGE_SIGN_INS_SQL,
  STATISTICS_GAMIFICATION_SQL,
  STATISTICS_PEAK_WINDOW_SQL,
  STATISTICS_REQUEST_TOTALS_SQL,
  STATISTICS_SIGN_INS_SQL,
  STATISTICS_TEACHER_SUMMARY_SQL,
  STATISTICS_UNIQUE_USERS_SQL,
  STATISTICS_USERS_BY_ROLE_SQL,
} from './statistics-queries';
import { resolveStatisticsRange, type ResolvedStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { readGamification, toRangeBody, type GamificationCounts, type StatisticsRangeBody } from './statistics-response';

type RequirementsQuery = StatisticsRangeInput & { minStudents?: number };

type RoleCounts = {
  student: number;
  lecturer: number;
  administrator: number;
};

type DatabaseHealth = { ok: boolean; latencyMs: number | null; startedAt: string | null };

type AdoptionTeacher = {
  userId: number;
  displayName: string;
  organizationNames: string[];
  groupsQualifying: number;
  studentsInQualifyingGroups: number;
};

type AdoptionTotals = {
  teachers: AdoptionTeacher[];
  teachersMeetingTarget: number;
  teachersWithAnyGroup: number;
  qualifyingGroups: number;
};

export type RequirementsResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  coverage: { requestStatsSince: string | null; userActivitySince: string | null; signInLogSince: string | null };
  availability: {
    met: boolean;
    domain: {
      expectedHost: string;
      requestHost: string;
      servedFromExpectedDomain: boolean;
      corsAllowsExpectedDomain: boolean;
    };
    uptime: { processStartedAt: string; processUptimeSeconds: number; database: DatabaseHealth };
    uniqueUsers: {
      target: number;
      actual: number;
      met: boolean;
      byRole: RoleCounts;
      uniqueLoggedInUsersFromSignInLog: number;
      source: string;
    };
  };
  performance: {
    organizationId: null;
    met: boolean;
    target: { averageResponseMs: number; concurrentUsers: number; minRequests: number };
    actual: {
      requests: number;
      averageResponseMs: number | null;
      p95Ms: number | null;
      maxMs: number;
      shareOver2sPercent: number | null;
    };
    peakWindow: {
      bucketStart: string | null;
      bucketMinutes: number;
      requests: number;
      averageResponseMs: number;
      peakInFlightRequests: number;
      distinctUsers: number;
    } | null;
    note: string;
  };
  adoption: {
    met: boolean;
    target: { teachers: number; groupsPerTeacher: number; minStudentsPerGroup: number };
    actual: { teachersMeetingTarget: number; teachersWithAnyGroup: number; qualifyingGroups: number };
    teachers: AdoptionTeacher[];
    gamification: GamificationCounts;
  };
};

type RequirementRows = {
  now: Date;
  range: ResolvedStatisticsRange;
  minStudents: number;
  requestHost: string;
  uniqueUsers: number;
  byRole: RoleCounts;
  signedInUsers: number;
  requests: Record<string, unknown>;
  peak: Record<string, unknown> | null;
  adoption: AdoptionTotals;
  gamification: GamificationCounts;
  requestStatsSince: string | null;
  userActivitySince: string | null;
  signInLogSince: string | null;
  database: DatabaseHealth;
};

/**
 * The three deployment indicators for the supervising person.
 */
@Injectable()
export class StatisticsRequirementsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Availability, response time, and lecturer adoption for the requested window.
   * With no window, the default semester is used.
   */
  async getRequirements(query: RequirementsQuery, req: Request, now: Date = new Date()): Promise<RequirementsResponse> {
    const range = resolveStatisticsRange(query, now, { defaultSemester: STATISTICS_DEFAULT_REQUIREMENTS_SEMESTER });
    const minStudents = query.minStudents ?? STATISTICS_MIN_STUDENTS_DEFAULT;
    const loaded = await this.loadRows(range, minStudents);
    return buildRequirements({
      now,
      range,
      minStudents,
      requestHost: req.hostname ?? '',
      uniqueUsers: readCount(loaded.uniqueRows[0]?.unique_users),
      byRole: readRoles(loaded.roleRows),
      signedInUsers: readCount(loaded.signInRows[0]?.unique_logged_in_users),
      requests: loaded.requestRows[0] ?? {},
      peak: loaded.peakRows[0] ?? null,
      adoption: readAdoption(loaded.teacherRows),
      gamification: readGamification(loaded.gamificationRows),
      requestStatsSince: toIsoTimestamp(loaded.requestSince[0]?.since),
      userActivitySince: toDateOnly(loaded.activitySince[0]?.since),
      signInLogSince: toIsoTimestamp(loaded.signInSince[0]?.since),
      database: loaded.database,
    });
  }

  private async loadRows(range: ResolvedStatisticsRange, minStudents: number) {
    const params = [range.fromDay, range.toDay, range.organizationId];
    const instants = [range.fromTs.toISOString(), range.toTs.toISOString(), range.organizationId];
    const requestWindow = [range.fromTs.toISOString(), range.toTs.toISOString()];
    const [uniqueRows, roleRows, signInRows, requestRows, peakRows, teacherRows, gamificationRows, requestSince, activitySince, signInSince, database] = await Promise.all([
      this.dataSource.query(STATISTICS_UNIQUE_USERS_SQL, params),
      this.dataSource.query(STATISTICS_USERS_BY_ROLE_SQL, params),
      this.dataSource.query(STATISTICS_SIGN_INS_SQL, instants),
      this.dataSource.query(STATISTICS_REQUEST_TOTALS_SQL, requestWindow),
      this.dataSource.query(STATISTICS_PEAK_WINDOW_SQL, requestWindow),
      this.dataSource.query(STATISTICS_TEACHER_SUMMARY_SQL, [...requestWindow, range.organizationId, minStudents]),
      this.dataSource.query(STATISTICS_GAMIFICATION_SQL, instants),
      this.dataSource.query(STATISTICS_COVERAGE_REQUESTS_SQL),
      this.dataSource.query(STATISTICS_COVERAGE_ACTIVITY_SQL),
      this.dataSource.query(STATISTICS_COVERAGE_SIGN_INS_SQL),
      this.readDatabase(),
    ]);
    return { uniqueRows, roleRows, signInRows, requestRows, peakRows, teacherRows, gamificationRows, requestSince, activitySince, signInSince, database };
  }

  private async readDatabase(): Promise<{ ok: boolean; latencyMs: number | null; startedAt: string | null }> {
    const started = Date.now();
    try {
      await this.dataSource.query('SELECT 1 AS statistics_database_ok');
      const rows = await this.dataSource.query('SELECT pg_postmaster_start_time() AS started_at');
      return { ok: true, latencyMs: Date.now() - started, startedAt: toIsoTimestamp(rows[0]?.started_at) };
    } catch {
      return { ok: false, latencyMs: null, startedAt: null };
    }
  }
}

function readRoles(rows: Array<{ role?: string; users?: unknown }>): RoleCounts {
  const counts: RoleCounts = { student: 0, lecturer: 0, administrator: 0 };
  for (const row of rows) {
    if (row.role === STUDENT_ROLE_NAME) {
      counts.student = readCount(row.users);
    }
    if (row.role === LECTURER_ROLE_NAME) {
      counts.lecturer = readCount(row.users);
    }
    if (row.role === ADMINISTRATOR_ROLE_NAME) {
      counts.administrator = readCount(row.users);
    }
  }
  return counts;
}

function readAdoption(rows: unknown[]): AdoptionTotals {
  const teachers = rows.map(mapTeacherSummary);
  const meeting = teachers.filter((teacher) => teacher.groupsQualifying >= STATISTICS_TARGET_GROUPS_PER_TEACHER);
  return {
    teachers: meeting.slice(0, STATISTICS_ADOPTION_TEACHER_PREVIEW_LIMIT),
    teachersMeetingTarget: meeting.length,
    teachersWithAnyGroup: teachers.length,
    qualifyingGroups: teachers.reduce((sum, teacher) => sum + teacher.groupsQualifying, 0),
  };
}

function mapTeacherSummary(raw: unknown): AdoptionTeacher & { groupsQualifying: number } {
  const row = raw as Record<string, unknown>;
  const groupsQualifying = readCount(row.groups_qualifying);
  return {
    userId: readCount(row.teacher_user_id),
    displayName: `${String(row.teacher_name ?? '')} ${String(row.teacher_surname ?? '')}`.trim(),
    organizationNames: readOrganizationNames(row.organizations),
    groupsQualifying,
    studentsInQualifyingGroups: readCount(row.students_in_qualifying),
  };
}

function readOrganizationNames(value: unknown): string[] {
  const parsed = typeof value === 'string' ? parseJson(value) : value;
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.map((item) => String((item as { name?: unknown }).name ?? ''));
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return [];
  }
}

function buildRequirements(input: RequirementRows): RequirementsResponse {
  const measured = readMeasuredRequests(input.requests);
  return {
    generatedAt: input.now.toISOString(),
    range: toRangeBody(input.range),
    coverage: {
      requestStatsSince: input.requestStatsSince,
      userActivitySince: input.userActivitySince,
      signInLogSince: input.signInLogSince,
    },
    availability: buildAvailability(input),
    performance: buildPerformance(measured, input.peak),
    adoption: buildAdoption(input),
  };
}

function buildAvailability(input: RequirementRows): RequirementsResponse['availability'] {
  const uniqueMet = input.uniqueUsers >= STATISTICS_TARGET_UNIQUE_USERS;
  const domain = readDomainStatus(input.requestHost);
  const uptimeSeconds = Math.floor(process.uptime());
  return {
    met: uniqueMet && input.database.ok,
    domain: {
      expectedHost: domain.expectedHost,
      requestHost: domain.requestHost,
      servedFromExpectedDomain: domain.servedFromExpectedDomain,
      corsAllowsExpectedDomain: domain.corsAllowsExpectedDomain,
    },
    uptime: {
      processStartedAt: new Date(input.now.getTime() - uptimeSeconds * STATISTICS_MS_PER_SECOND).toISOString(),
      processUptimeSeconds: uptimeSeconds,
      database: input.database,
    },
    uniqueUsers: {
      target: STATISTICS_TARGET_UNIQUE_USERS,
      actual: input.uniqueUsers,
      met: uniqueMet,
      byRole: input.byRole,
      uniqueLoggedInUsersFromSignInLog: input.signedInUsers,
      source: 'analytics.user_daily_activity',
    },
  };
}

function readMeasuredRequests(row: Record<string, unknown>) {
  const requests = readCount(row.requests);
  const histogram = {
    le50: readCount(row.le_50),
    le100: readCount(row.le_100),
    le250: readCount(row.le_250),
    le500: readCount(row.le_500),
    le1000: readCount(row.le_1000),
    le2000: readCount(row.le_2000),
    gt2000: readCount(row.gt_2000),
  };
  return {
    requests,
    averageResponseMs: averageMs(readCount(row.total_duration_ms), requests),
    p95Ms: estimatePercentileMs(histogram, STATISTICS_PERCENTILE_P95, readCount(row.max_duration_ms)),
    maxMs: readCount(row.max_duration_ms),
    shareOver2sPercent: percentOf(histogram.gt2000, requests),
  };
}

function buildPerformance(
  measured: ReturnType<typeof readMeasuredRequests>,
  peak: Record<string, unknown> | null,
): RequirementsResponse['performance'] {
  const performanceMet = measured.averageResponseMs !== null
    && measured.averageResponseMs <= STATISTICS_TARGET_AVERAGE_RESPONSE_MS
    && measured.requests >= STATISTICS_TARGET_MIN_REQUESTS;
  return {
    organizationId: null,
    met: performanceMet,
    target: {
      averageResponseMs: STATISTICS_TARGET_AVERAGE_RESPONSE_MS,
      concurrentUsers: STATISTICS_TARGET_CONCURRENT_USERS,
      minRequests: STATISTICS_TARGET_MIN_REQUESTS,
    },
    actual: measured,
    peakWindow: peak === null ? null : {
      bucketStart: toIsoTimestamp(peak.bucket_start),
      bucketMinutes: STATISTICS_BUCKET_MINUTES,
      requests: readCount(peak.requests),
      averageResponseMs: readCount(peak.average_ms),
      peakInFlightRequests: readCount(peak.peak_in_flight),
      distinctUsers: readCount(peak.distinct_users),
    },
    note: STATISTICS_PERFORMANCE_NOTE,
  };
}

function buildAdoption(input: RequirementRows): RequirementsResponse['adoption'] {
  return {
    met: input.adoption.teachersMeetingTarget >= STATISTICS_TARGET_TEACHERS,
    target: {
      teachers: STATISTICS_TARGET_TEACHERS,
      groupsPerTeacher: STATISTICS_TARGET_GROUPS_PER_TEACHER,
      minStudentsPerGroup: input.minStudents,
    },
    actual: {
      teachersMeetingTarget: input.adoption.teachersMeetingTarget,
      teachersWithAnyGroup: input.adoption.teachersWithAnyGroup,
      qualifyingGroups: input.adoption.qualifyingGroups,
    },
    teachers: input.adoption.teachers,
    gamification: input.gamification,
  };
}
