import { ZipStore } from '../../common/zip-store.util';
import {
  COMPLETION_REPORT_SCHEMA_VERSION,
  GAMIFICATION_ZIP_ENTRY_COUNT,
  GAMIFICATION_ZIP_ENTRY_NAMES,
} from '../../constants/group-report-constants';
import type {
  GroupGamificationReport,
  GroupShopReport,
} from '../group-gamification-report.types';
import { renderCompletionsCsv } from './completion-report-csv';
import type { CompletionMatrixReport } from './completion-report.types';
import type { GroupReportStatistics } from './group-report-statistics';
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

/**
 * One ZIP with four CSVs: participants, completions, shop, statistics.
 */
export function buildGamificationCsvZip(input: GamificationCsvZipInput): Buffer {
  const names = GAMIFICATION_ZIP_ENTRY_NAMES[csvLang(input.lang)];
  const parsedDate = new Date(input.report.generatedAt);
  const modifiedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const entries = [
    {
      name: names.participants,
      data: Buffer.from(input.renderParticipantsCsv(input.report, input.lang), 'utf8'),
      modifiedAt,
    },
    {
      name: names.completions,
      data: Buffer.from(
        renderCompletionsCsv(completionsModelFromGamification(input.report), input.lang),
        'utf8',
      ),
      modifiedAt,
    },
    {
      name: names.shop,
      data: Buffer.from(input.renderShopItemsCsv(input.shop, input.lang), 'utf8'),
      modifiedAt,
    },
    {
      name: names.statistics,
      data: Buffer.from(renderStatisticsCsv(input.statistics, input.lang), 'utf8'),
      modifiedAt,
    },
  ];
  if (entries.length !== GAMIFICATION_ZIP_ENTRY_COUNT) {
    throw new Error(`Gamification ZIP must contain ${GAMIFICATION_ZIP_ENTRY_COUNT} files`);
  }
  return ZipStore.build(entries);
}
