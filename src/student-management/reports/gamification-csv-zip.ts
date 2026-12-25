import { ZipStore } from '../../common/zip-store.util';
import {
  COMPLETION_REPORT_SCHEMA_VERSION,
  GAMIFICATION_ZIP_ENTRY_COUNT,
  GAMIFICATION_ZIP_ENTRY_NAMES,
  GROUP_REPORT_BADGE_SEPARATOR,
  PARTICIPANT_CSV_SECRET_BADGE_SUFFIX,
  PARTICIPANT_CSV_SUMMARY_NONE,
  PARTICIPANT_SUMMARY_CSV_HEADERS_BY_LANG,
} from '../../constants/group-report-constants';
import { serializeCsv } from '../csv.util';
import type {
  GroupGamificationReport,
  GroupReportStudent,
  GroupShopReport,
} from '../group-gamification-report.types';
import { renderCompletionsCsv } from './completion-report-csv';
import type { CompletionMatrixReport } from './completion-report.types';
import type { GroupReportStatistics } from './group-report-statistics';
import { participantSummaryFromGamification } from './participant-report-summary';
import { ReportLang } from './report-format';
import { REPORT_TYPE_COMPLETIONS } from './report-types';
import { renderStatisticsCsv } from './statistics-report-csv';

export interface GamificationCsvZipInput {
  readonly report: GroupGamificationReport;
  readonly shop: GroupShopReport;
  readonly statistics: GroupReportStatistics;
  readonly lang: ReportLang;
  readonly renderParticipantsCsv: (report: GroupGamificationReport, lang: ReportLang) => string;
  readonly renderShopItemsCsv: (shop: GroupShopReport, lang: ReportLang) => string;
}

function csvLang(lang: ReportLang): 'pl' | 'en' {
  return lang === ReportLang.En ? 'en' : 'pl';
}

function studentLabel(student: GroupReportStudent): string {
  const fullName = `${student.surname} ${student.name}`.trim();
  if (student.nickname.length > 0 && student.nickname !== fullName) {
    return `${fullName} (${student.nickname})`;
  }
  return fullName;
}

function completionsModelFromGamification(report: GroupGamificationReport): CompletionMatrixReport {
  return {
    schemaVersion: COMPLETION_REPORT_SCHEMA_VERSION,
    generatedAt: report.generatedAt,
    group: { id: report.group.id, name: report.group.name },
    scope: { type: REPORT_TYPE_COMPLETIONS },
    activities: report.activities.map((activity) => ({
      id: activity.id,
      stageId: activity.stageId,
      stageName: activity.stageName,
      name: activity.name,
    })),
    students: report.students.map((student) => ({
      accountId: student.accountId,
      name: student.name,
      surname: student.surname,
      nickname: student.nickname,
      completed: student.activities.completed,
      total: student.activities.total,
      activities: student.activities.items.map((item) => ({
        activityId: item.activityId,
        status: item.status,
      })),
    })),
  };
}

function renderParticipantsSummaryCsv(report: GroupGamificationReport, lang: ReportLang): string {
  const key = csvLang(lang);
  const none = lang === ReportLang.En ? PARTICIPANT_CSV_SUMMARY_NONE : 'brak';
  const secretSuffix = lang === ReportLang.En ? PARTICIPANT_CSV_SECRET_BADGE_SUFFIX : ' (sekretna)';
  const rows = report.students.map((student) => {
    const summary = participantSummaryFromGamification(
      student,
      student.activities.completed,
      student.activities.total,
    );
    const badges = summary.badges.length === 0
      ? none
      : summary.badges
        .map((badge) => (badge.isSecret ? `${badge.name}${secretSuffix}` : badge.name))
        .join(GROUP_REPORT_BADGE_SEPARATOR);
    return [
      studentLabel(student),
      student.nickname,
      summary.rank?.name ?? none,
      String(summary.balance),
      String(summary.earned),
      String(summary.activities.completed),
      String(summary.activities.total),
      String(summary.activities.percent),
      badges,
      String(summary.items.owned),
      String(summary.items.purchased),
      String(summary.items.used),
    ];
  });
  return serializeCsv([...PARTICIPANT_SUMMARY_CSV_HEADERS_BY_LANG[key]], rows);
}

/**
 * One ZIP with five CSVs: participants, completions, participant summaries, shop, statistics.
 */
export function buildGamificationCsvZip(input: GamificationCsvZipInput): Buffer {
  const names = GAMIFICATION_ZIP_ENTRY_NAMES[csvLang(input.lang)];
  const entries = [
    {
      name: names.participants,
      data: Buffer.from(input.renderParticipantsCsv(input.report, input.lang), 'utf8'),
    },
    {
      name: names.completions,
      data: Buffer.from(
        renderCompletionsCsv(completionsModelFromGamification(input.report), input.lang),
        'utf8',
      ),
    },
    {
      name: names.summary,
      data: Buffer.from(renderParticipantsSummaryCsv(input.report, input.lang), 'utf8'),
    },
    {
      name: names.shop,
      data: Buffer.from(input.renderShopItemsCsv(input.shop, input.lang), 'utf8'),
    },
    {
      name: names.statistics,
      data: Buffer.from(renderStatisticsCsv(input.statistics, input.lang), 'utf8'),
    },
  ];
  if (entries.length !== GAMIFICATION_ZIP_ENTRY_COUNT) {
    throw new Error(`Gamification ZIP must contain ${GAMIFICATION_ZIP_ENTRY_COUNT} files`);
  }
  return ZipStore.build(entries);
}
