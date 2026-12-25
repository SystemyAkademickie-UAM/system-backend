import {
  GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR,
  PARTICIPANT_CSV_HEADERS_BY_LANG,
  PARTICIPANT_CSV_SECRET_BADGE_SUFFIX,
  PARTICIPANT_CSV_SUMMARY_ACTIVITIES,
  PARTICIPANT_CSV_SUMMARY_BADGES,
  PARTICIPANT_CSV_SUMMARY_BALANCE,
  PARTICIPANT_CSV_SUMMARY_EARNED,
  PARTICIPANT_CSV_SUMMARY_ITEMS_OWNED,
  PARTICIPANT_CSV_SUMMARY_ITEMS_PURCHASED,
  PARTICIPANT_CSV_SUMMARY_ITEMS_USED,
  PARTICIPANT_CSV_SUMMARY_NONE,
  PARTICIPANT_CSV_SUMMARY_RANK,
  REPORT_ACTIVITY_STATUS_COMPLETED,
  REPORT_CSV_COMPLETED_CELL,
  REPORT_CSV_NOT_COMPLETED_CELL,
  REPORT_PERSON_CSV_HEADERS_BY_LANG,
} from '../../constants/group-report-constants';
import { CSV_BOM, CSV_SEPARATOR, escapeCsvField, serializeCsv } from '../csv.util';
import type { CompletionMatrixReport, ParticipantReportSummary } from './completion-report.types';
import {
  emptyParticipantSummary,
  formatParticipantActivityCounts,
} from './participant-report-summary';
import { ReportLang } from './report-format';
import { REPORT_TYPE_PARTICIPANT } from './report-types';

function csvLang(lang: ReportLang): 'pl' | 'en' {
  return lang === ReportLang.En ? 'en' : 'pl';
}

/**
 * Renders completions CSV.
 * Group and stage reports keep the historical student × activity matrix.
 * The participant report prepends a labeled summary, then one row per activity.
 */
export function renderCompletionsCsv(
  report: CompletionMatrixReport,
  lang: ReportLang = ReportLang.En,
): string {
  if (report.scope.type === REPORT_TYPE_PARTICIPANT) {
    return renderParticipantCsv(report, lang);
  }
  return renderMatrixCsv(report, lang);
}

function renderMatrixCsv(report: CompletionMatrixReport, lang: ReportLang): string {
  const key = csvLang(lang);
  const header = [
    ...REPORT_PERSON_CSV_HEADERS_BY_LANG[key],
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
    return [student.name, student.surname, student.nickname, ...cells];
  });
  return serializeCsv(header, rows);
}

function renderParticipantCsv(report: CompletionMatrixReport, lang: ReportLang): string {
  const student = report.students[0];
  const summary = report.summary ?? emptyParticipantSummary(student?.completed ?? 0, student?.total ?? 0);
  const summaryBlock = serializeLabeledPairs(participantSummaryCsvRows(summary));
  const headers = [...PARTICIPANT_CSV_HEADERS_BY_LANG[csvLang(lang)]];
  if (student === undefined) {
    return joinCsvBlocks(summaryBlock, serializeCsv(headers, []));
  }
  const statusByActivity = new Map(
    student.activities.map((activity) => [activity.activityId, activity.status]),
  );
  const rows = report.activities.map((activity) => [
    student.name,
    student.surname,
    student.nickname,
    activity.stageName,
    activity.name,
    statusByActivity.get(activity.id) === REPORT_ACTIVITY_STATUS_COMPLETED
      ? REPORT_CSV_COMPLETED_CELL
      : REPORT_CSV_NOT_COMPLETED_CELL,
  ]);
  return joinCsvBlocks(summaryBlock, serializeCsv(headers, rows));
}

function participantSummaryCsvRows(summary: ParticipantReportSummary): Array<[string, string]> {
  const badges = summary.badges.length === 0
    ? PARTICIPANT_CSV_SUMMARY_NONE
    : summary.badges.map((badge) => (
      badge.isSecret ? `${badge.name}${PARTICIPANT_CSV_SECRET_BADGE_SUFFIX}` : badge.name
    )).join(', ');
  return [
    [PARTICIPANT_CSV_SUMMARY_RANK, summary.rank?.name ?? PARTICIPANT_CSV_SUMMARY_NONE],
    [PARTICIPANT_CSV_SUMMARY_BALANCE, String(summary.balance)],
    [PARTICIPANT_CSV_SUMMARY_EARNED, String(summary.earned)],
    [PARTICIPANT_CSV_SUMMARY_ACTIVITIES, formatParticipantActivityCounts(summary)],
    [PARTICIPANT_CSV_SUMMARY_BADGES, badges],
    [PARTICIPANT_CSV_SUMMARY_ITEMS_OWNED, String(summary.items.owned)],
    [PARTICIPANT_CSV_SUMMARY_ITEMS_PURCHASED, String(summary.items.purchased)],
    [PARTICIPANT_CSV_SUMMARY_ITEMS_USED, String(summary.items.used)],
  ];
}

function serializeLabeledPairs(pairs: ReadonlyArray<readonly [string, string]>): string {
  const lines = pairs.map(([label, value]) => (
    `${escapeCsvField(label)}${CSV_SEPARATOR}${escapeCsvField(value)}`
  ));
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

function joinCsvBlocks(first: string, second: string): string {
  const rest = second.startsWith(CSV_BOM) ? second.slice(CSV_BOM.length) : second;
  return `${first}\r\n${rest}`;
}
