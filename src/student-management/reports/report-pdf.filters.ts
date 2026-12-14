import { BadRequestException } from '@nestjs/common';

import { REPORT_PDF_NO_RANK, REPORT_PERCENT_MAX } from '../../constants/group-report-constants';
import type { GroupGamificationReport, GroupReportStudent } from '../group-gamification-report.types';

const COMBINING_MARKS = /\p{M}/gu;
const NON_DECOMPOSABLE_LETTERS: Record<string, string> = { ł: 'l', đ: 'd', ø: 'o' };
const NON_DECOMPOSABLE_PATTERN = /[łđø]/g;
const COMPLETED = 'completed';

/** Filters the gamification PDF applies. CSV, JSON, and XML ignore them. */
export interface GamificationPdfFilters {
  readonly rankId: string | null;
  readonly stageId: number | null;
  readonly onlyIncomplete: boolean;
  readonly query: string;
}

export interface GamificationPdfFilterInput {
  readonly rankId?: string;
  readonly stageId?: string;
  readonly onlyIncomplete?: string;
  readonly q?: string;
}

/**
 * Same search folding as the report page (`normalizeSearchText` in groupReportModel.js):
 * lower-case, NFD, drop combining marks, then ł/đ/ø.
 */
export function normalizeReportSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(NON_DECOMPOSABLE_PATTERN, (letter) => NON_DECOMPOSABLE_LETTERS[letter] ?? letter);
}

/**
 * Parses gamification PDF filters.
 * An unknown rank or stage id is HTTP 400. `rankId=none` means participants with no rank.
 * `stageId` does not by itself remove participants; it only limits the incomplete check and the activity columns.
 */
export function parseGamificationPdfFilters(
  report: GroupGamificationReport,
  input: GamificationPdfFilterInput,
): GamificationPdfFilters {
  const rankId = parseRankId(report, input.rankId);
  const stageId = parseStageId(report, input.stageId);
  const onlyIncomplete = parseOnlyIncomplete(input.onlyIncomplete);
  const query = input.q?.trim() ?? '';
  return { rankId, stageId, onlyIncomplete, query };
}

/** Participant rows the PDF draws. Semantics match `filterStudents` on the report page. */
export function filterGamificationStudents(
  report: GroupGamificationReport,
  filters: GamificationPdfFilters,
): readonly GroupReportStudent[] {
  const normalizedQuery = normalizeReportSearchText(filters.query).trim();
  const stageActivities = filters.stageId === null
    ? report.activities
    : report.activities.filter((activity) => activity.stageId === filters.stageId);
  return report.students.filter((student) => {
    if (!matchesRank(student, filters.rankId)) {
      return false;
    }
    if (normalizedQuery.length > 0) {
      const haystack = normalizeReportSearchText(
        [student.name, student.surname, student.nickname, student.email].filter((part) => part.length > 0).join(' '),
      );
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    if (!filters.onlyIncomplete) {
      return true;
    }
    if (filters.stageId !== null) {
      return stageActivities.some((activity) => activityStatus(student, activity.id) !== COMPLETED);
    }
    return student.activities.completed < student.activities.total;
  });
}

export function completionPercent(completed: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  const percent = Math.round((completed / total) * REPORT_PERCENT_MAX);
  return Math.min(REPORT_PERCENT_MAX, Math.max(0, percent));
}

function parseRankId(report: GroupGamificationReport, raw: string | undefined): string | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  const rankId = raw.trim();
  if (rankId === REPORT_PDF_NO_RANK) {
    return REPORT_PDF_NO_RANK;
  }
  if (!/^\d+$/.test(rankId)) {
    throw new BadRequestException('Invalid rankId');
  }
  const known = report.students.some((student) => student.rank !== null && String(student.rank.id) === rankId);
  if (!known) {
    throw new BadRequestException(`Unknown rank id ${rankId}`);
  }
  return rankId;
}

function parseStageId(report: GroupGamificationReport, raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') {
    return null;
  }
  if (!/^\d+$/.test(raw.trim())) {
    throw new BadRequestException('Invalid stageId');
  }
  const stageId = Number(raw.trim());
  const known = report.activities.some((activity) => activity.stageId === stageId);
  if (!known) {
    throw new BadRequestException(`Unknown stage id ${stageId}`);
  }
  return stageId;
}

function parseOnlyIncomplete(raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === '' || raw === '0') {
    return false;
  }
  if (raw === '1') {
    return true;
  }
  throw new BadRequestException('Invalid onlyIncomplete value');
}

function matchesRank(student: GroupReportStudent, rankId: string | null): boolean {
  if (rankId === null) {
    return true;
  }
  if (rankId === REPORT_PDF_NO_RANK) {
    return student.rank === null;
  }
  return String(student.rank?.id) === rankId;
}

function activityStatus(student: GroupReportStudent, activityId: number): string | undefined {
  return student.activities.items.find((item) => item.activityId === activityId)?.status;
}
