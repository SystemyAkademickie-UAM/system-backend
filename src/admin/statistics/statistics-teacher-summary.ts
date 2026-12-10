import {
  STATISTICS_TARGET_GROUPS_PER_TEACHER,
} from '../../constants/statistics-constants';

export type TeacherGroupRecord = {
  groupId: number;
  groupName: string;
  createdAt: string | null;
  teacherUserId: number;
  organizationId: number;
  organizationName: string;
  students: number;
  activeInRange: boolean;
  qualifies: boolean;
  teacherName: string;
  teacherSurname: string;
  teacherEmail: string;
};

export type TeacherGroupBody = {
  id: number;
  name: string;
  students: number;
  createdAt: string | null;
  activeInRange: boolean;
  qualifies: boolean;
};

export type TeacherSummary = {
  userId: number;
  displayName: string;
  email: string;
  organizations: Array<{ id: number; name: string }>;
  organizationNames: string[];
  groupsTotal: number;
  groupsQualifying: number;
  studentsInQualifyingGroups: number;
  meetsTarget: boolean;
  groups: TeacherGroupBody[];
};

/**
 * One row per person, summing groups across that person's organizations.
 */
export function summarizeTeachers(rows: readonly TeacherGroupRecord[]): TeacherSummary[] {
  const byUser = new Map<number, TeacherSummary>();
  for (const row of rows) {
    const summary = byUser.get(row.teacherUserId) ?? emptySummary(row);
    addOrganization(summary, row.organizationId, row.organizationName);
    summary.groupsTotal += 1;
    summary.groups.push({
      id: row.groupId,
      name: row.groupName,
      students: row.students,
      createdAt: row.createdAt,
      activeInRange: row.activeInRange,
      qualifies: row.qualifies,
    });
    if (row.qualifies) {
      summary.groupsQualifying += 1;
      summary.studentsInQualifyingGroups += row.students;
    }
    summary.meetsTarget = summary.groupsQualifying >= STATISTICS_TARGET_GROUPS_PER_TEACHER;
    byUser.set(row.teacherUserId, summary);
  }
  return [...byUser.values()].sort(compareTeachers);
}

function emptySummary(row: TeacherGroupRecord): TeacherSummary {
  return {
    userId: row.teacherUserId,
    displayName: `${row.teacherName} ${row.teacherSurname}`.trim(),
    email: row.teacherEmail,
    organizations: [],
    organizationNames: [],
    groupsTotal: 0,
    groupsQualifying: 0,
    studentsInQualifyingGroups: 0,
    meetsTarget: false,
    groups: [],
  };
}

function addOrganization(summary: TeacherSummary, organizationId: number, organizationName: string): void {
  const alreadyListed = summary.organizations.some((organization) => organization.id === organizationId);
  if (alreadyListed) {
    return;
  }
  summary.organizations.push({ id: organizationId, name: organizationName });
  summary.organizationNames.push(organizationName);
}

function compareTeachers(left: TeacherSummary, right: TeacherSummary): number {
  if (right.groupsQualifying !== left.groupsQualifying) {
    return right.groupsQualifying - left.groupsQualifying;
  }
  if (right.groupsTotal !== left.groupsTotal) {
    return right.groupsTotal - left.groupsTotal;
  }
  return left.userId - right.userId;
}
