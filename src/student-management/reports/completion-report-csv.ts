import {
  COMPLETION_MATRIX_CSV_STUDENT_HEADER,
  GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR,
  PARTICIPANT_CSV_HEADERS,
  REPORT_ACTIVITY_STATUS_COMPLETED,
  REPORT_CSV_COMPLETED_CELL,
  REPORT_CSV_NOT_COMPLETED_CELL,
} from '../../constants/group-report-constants';
import { serializeCsv } from '../csv.util';
import type { CompletionMatrixReport, CompletionReportStudent } from './completion-report.types';
import { REPORT_TYPE_PARTICIPANT } from './report-types';

/**
 * Renders the historical completions CSV.
 * Group and stage reports are a student × activity matrix; the participant report is one row per activity.
 * Bytes match the previous `ReportsService` output: `;`, BOM, CRLF, formula guard, English headers.
 */
export function renderCompletionsCsv(report: CompletionMatrixReport): string {
  if (report.scope.type === REPORT_TYPE_PARTICIPANT) {
    return renderParticipantCsv(report);
  }
  return renderMatrixCsv(report);
}

function renderMatrixCsv(report: CompletionMatrixReport): string {
  const header = [
    COMPLETION_MATRIX_CSV_STUDENT_HEADER,
    ...report.activities.map(
      (activity) => `${activity.stageName}${GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR}${activity.name}`,
    ),
  ];
  const rows = report.students.map((student) => {
    const statusByActivity = new Map(
      student.activities.map((activity) => [activity.activityId, activity.status]),
    );
    const cells = report.activities.map((activity) =>
      statusByActivity.get(activity.id) === REPORT_ACTIVITY_STATUS_COMPLETED
        ? REPORT_CSV_COMPLETED_CELL
        : REPORT_CSV_NOT_COMPLETED_CELL);
    return [formatStudentName(student), ...cells];
  });
  return serializeCsv(header, rows);
}

function renderParticipantCsv(report: CompletionMatrixReport): string {
  const student = report.students[0];
  if (student === undefined) {
    return serializeCsv([...PARTICIPANT_CSV_HEADERS], []);
  }
  const label = formatStudentName(student);
  const statusByActivity = new Map(
    student.activities.map((activity) => [activity.activityId, activity.status]),
  );
  const rows = report.activities.map((activity) => [
    label,
    activity.stageName,
    activity.name,
    statusByActivity.get(activity.id) === REPORT_ACTIVITY_STATUS_COMPLETED
      ? REPORT_CSV_COMPLETED_CELL
      : REPORT_CSV_NOT_COMPLETED_CELL,
  ]);
  return serializeCsv([...PARTICIPANT_CSV_HEADERS], rows);
}

function formatStudentName(student: CompletionReportStudent): string {
  const fullName = `${student.surname} ${student.name}`.trim();
  if (student.nickname && student.nickname !== fullName) {
    return `${fullName} (${student.nickname})`;
  }
  return fullName;
}
