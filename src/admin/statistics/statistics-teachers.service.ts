import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import {
  STATISTICS_MIN_STUDENTS_DEFAULT,
  STATISTICS_PAGE_LIMIT_DEFAULT,
  STATISTICS_TARGET_GROUPS_PER_TEACHER,
} from '../../constants/statistics-constants';
import { readCount, readFlag, toIsoTimestamp } from './statistics-numbers';
import {
  buildTeacherCountSql,
  buildTeacherPageSql,
  STATISTICS_TEACHER_GROUPS_FOR_USERS_SQL,
  STATISTICS_TEACHER_LAST_SEEN_SQL,
} from './statistics-queries';
import { resolveStatisticsRange, type StatisticsRangeInput } from './statistics-range';
import { toRangeBody, type StatisticsRangeBody } from './statistics-response';
import { type TeacherGroupRecord } from './statistics-teacher-summary';

type TeachersQuery = StatisticsRangeInput & {
  minStudents?: number;
  onlyQualifying?: boolean;
  limit?: number;
  offset?: number;
};

type TeacherGroupBody = {
  id: number;
  name: string;
  students: number;
  createdAt: string | null;
  activeInRange: boolean;
  qualifies: boolean;
};

export type TeachersResponse = {
  generatedAt: string;
  range: StatisticsRangeBody;
  target: { groupsPerTeacher: number; minStudentsPerGroup: number };
  total: number;
  limit: number;
  offset: number;
  items: Array<{
    userId: number;
    displayName: string;
    email: string;
    organizations: Array<{ id: number; name: string }>;
    groupsTotal: number;
    groupsQualifying: number;
    studentsInQualifyingGroups: number;
    meetsTarget: boolean;
    lastActivityAt: string | null;
    groups: TeacherGroupBody[];
  }>;
};

/**
 * Lecturer rows behind the adoption indicator.
 */
@Injectable()
export class StatisticsTeachersService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * People with the lecturer role, their groups, and whether they meet the two-group target.
   */
  async getTeachers(query: TeachersQuery, now: Date = new Date()): Promise<TeachersResponse> {
    const range = resolveStatisticsRange(query, now);
    const minStudents = query.minStudents ?? STATISTICS_MIN_STUDENTS_DEFAULT;
    const limit = query.limit ?? STATISTICS_PAGE_LIMIT_DEFAULT;
    const offset = query.offset ?? 0;
    const onlyQualifying = query.onlyQualifying === true;
    const windowParams = [range.fromTs.toISOString(), range.toTs.toISOString(), range.organizationId, minStudents];
    const [countRows, pageRows] = await Promise.all([
      this.dataSource.query(buildTeacherCountSql(onlyQualifying), windowParams),
      this.dataSource.query(buildTeacherPageSql(onlyQualifying), [...windowParams, limit, offset]),
    ]);
    const teachers = (pageRows as unknown[]).map(mapTeacherPageRow);
    const groups = await this.readGroups(windowParams, teachers.map((teacher) => teacher.userId));
    const lastSeen = await this.readLastSeen(teachers.map((teacher) => teacher.userId));
    return {
      generatedAt: now.toISOString(),
      range: toRangeBody(range),
      target: { groupsPerTeacher: STATISTICS_TARGET_GROUPS_PER_TEACHER, minStudentsPerGroup: minStudents },
      total: readCount((countRows as Array<{ total?: unknown }>)[0]?.total),
      limit,
      offset,
      items: teachers.map((teacher) => ({
        ...teacher,
        lastActivityAt: lastSeen.get(teacher.userId) ?? null,
        groups: (groups.get(teacher.userId) ?? []).map(toPublicGroup),
      })),
    };
  }

  private async readGroups(
    windowParams: unknown[],
    userIds: number[],
  ): Promise<Map<number, TeacherGroupRecord[]>> {
    const grouped = new Map<number, TeacherGroupRecord[]>();
    if (userIds.length === 0) {
      return grouped;
    }
    const rows: unknown[] = await this.dataSource.query(STATISTICS_TEACHER_GROUPS_FOR_USERS_SQL, [...windowParams, userIds]);
    for (const raw of rows) {
      const group = mapGroupRow(raw);
      const current = grouped.get(group.teacherUserId) ?? [];
      current.push(group);
      grouped.set(group.teacherUserId, current);
    }
    return grouped;
  }

  private async readLastSeen(userIds: number[]): Promise<Map<number, string>> {
    const seen = new Map<number, string>();
    if (userIds.length === 0) {
      return seen;
    }
    const rows: Array<{ user_id?: unknown; last_activity_at?: unknown }> = await this.dataSource.query(
      STATISTICS_TEACHER_LAST_SEEN_SQL,
      [userIds],
    );
    for (const row of rows) {
      const iso = toIsoTimestamp(row.last_activity_at);
      if (iso !== null) {
        seen.set(readCount(row.user_id), iso);
      }
    }
    return seen;
  }
}

type TeacherPageRow = {
  userId: number;
  displayName: string;
  email: string;
  organizations: Array<{ id: number; name: string }>;
  groupsTotal: number;
  groupsQualifying: number;
  studentsInQualifyingGroups: number;
  meetsTarget: boolean;
};

function mapTeacherPageRow(raw: unknown): TeacherPageRow {
  const row = raw as Record<string, unknown>;
  const groupsQualifying = readCount(row.groups_qualifying);
  return {
    userId: readCount(row.teacher_user_id),
    displayName: `${String(row.teacher_name ?? '')} ${String(row.teacher_surname ?? '')}`.trim(),
    email: String(row.teacher_email ?? ''),
    organizations: readOrganizations(row.organizations),
    groupsTotal: readCount(row.groups_total),
    groupsQualifying,
    studentsInQualifyingGroups: readCount(row.students_in_qualifying),
    meetsTarget: groupsQualifying >= STATISTICS_TARGET_GROUPS_PER_TEACHER,
  };
}

function readOrganizations(value: unknown): Array<{ id: number; name: string }> {
  const parsed = typeof value === 'string' ? parseOrganizationJson(value) : value;
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.map((item) => {
    const row = item as { id?: unknown; name?: unknown };
    return { id: readCount(row.id), name: String(row.name ?? '') };
  });
}

function parseOrganizationJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return [];
  }
}

function toPublicGroup(group: TeacherGroupRecord): TeacherGroupBody {
  return {
    id: group.groupId,
    name: group.groupName,
    students: group.students,
    createdAt: group.createdAt,
    activeInRange: group.activeInRange,
    qualifies: group.qualifies,
  };
}

function mapGroupRow(raw: unknown): TeacherGroupRecord {
  const row = raw as Record<string, unknown>;
  return {
    groupId: readCount(row.group_id),
    groupName: String(row.group_name ?? ''),
    createdAt: toIsoTimestamp(row.created_at),
    teacherUserId: readCount(row.teacher_user_id),
    organizationId: readCount(row.organization_id),
    organizationName: String(row.organization_name ?? ''),
    students: readCount(row.students),
    activeInRange: readFlag(row.active_in_window),
    qualifies: readFlag(row.qualifies),
    teacherName: String(row.teacher_name ?? ''),
    teacherSurname: String(row.teacher_surname ?? ''),
    teacherEmail: String(row.teacher_email ?? ''),
  };
}
