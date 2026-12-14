import {
  COMPLETION_REPORT_SCHEMA_VERSION,
  REPORT_ACTIVITY_STATUS_COMPLETED,
  REPORT_ACTIVITY_STATUS_NOT_COMPLETED,
} from '../../constants/group-report-constants';
import type {
  CompletionMatrixReport,
  CompletionReportActivity,
  CompletionReportStudent,
} from './completion-report.types';

/** Student row from the enrollment join. */
export interface CompletionSourceStudent {
  accountId: number;
  name: string;
  surname: string;
  nickname: string;
}

/** Flat stage + activity pair from the joined query. */
export interface CompletionSourceActivity {
  stageId: number;
  stageName: string;
  activityId: number;
  activityName: string;
}

/** Inputs shared by the three completion-matrix scopes. */
export interface BuildCompletionReportInput {
  readonly generatedAt: string;
  readonly publicGroupId: number;
  readonly groupName: string;
  readonly scope: CompletionMatrixReport['scope'];
  readonly students: readonly CompletionSourceStudent[];
  readonly stageActivities: readonly CompletionSourceActivity[];
  /** Keys are `accountId:activityId` for rows present in the activity backlog. */
  readonly completions: ReadonlySet<string>;
}

/**
 * Assembles the completions / stage / participant model from the same rows the CSV uses.
 * Completion counts are derived here; there is no separate stats query.
 */
export function buildCompletionReport(input: BuildCompletionReportInput): CompletionMatrixReport {
  const activities: CompletionReportActivity[] = input.stageActivities.map((row) => ({
    id: row.activityId,
    stageId: row.stageId,
    stageName: row.stageName,
    name: row.activityName,
  }));
  const students: CompletionReportStudent[] = input.students.map((student) => {
    const studentActivities = activities.map((activity) => ({
      activityId: activity.id,
      status: input.completions.has(`${student.accountId}:${activity.id}`)
        ? REPORT_ACTIVITY_STATUS_COMPLETED
        : REPORT_ACTIVITY_STATUS_NOT_COMPLETED,
    }));
    const completed = studentActivities.filter(
      (activity) => activity.status === REPORT_ACTIVITY_STATUS_COMPLETED,
    ).length;
    return {
      accountId: student.accountId,
      name: student.name,
      surname: student.surname,
      nickname: student.nickname,
      completed,
      total: activities.length,
      activities: studentActivities,
    };
  });
  return {
    schemaVersion: COMPLETION_REPORT_SCHEMA_VERSION,
    generatedAt: input.generatedAt,
    group: { id: input.publicGroupId, name: input.groupName },
    scope: input.scope,
    activities,
    students,
  };
}
