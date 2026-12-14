/**
 * @file participant-report-summary.ts
 * @description Builds the participant-report summary from the gamification student row.
 */

import type { GroupReportStudent } from '../group-gamification-report.types';
import type { ParticipantReportSummary } from './completion-report.types';
import { completionPercent } from './report-pdf.filters';

function emptyItems(): ParticipantReportSummary['items'] {
  return { owned: 0, purchased: 0, used: 0 };
}

/**
 * Summary with zeros and no rank. Activity counts come from the completion matrix.
 */
export function emptyParticipantSummary(completed: number, total: number): ParticipantReportSummary {
  return {
    rank: null,
    balance: 0,
    earned: 0,
    activities: {
      completed,
      total,
      percent: completionPercent(completed, total),
    },
    badges: [],
    items: emptyItems(),
  };
}

/**
 * Maps one gamification student onto the participant summary.
 * Activity totals stay those of the completion model so they match the list below.
 */
export function participantSummaryFromGamification(
  student: GroupReportStudent | undefined,
  completed: number,
  total: number,
): ParticipantReportSummary {
  if (student === undefined) {
    return emptyParticipantSummary(completed, total);
  }
  const owned = student.items.owned.reduce((sum, item) => sum + item.quantity, 0);
  return {
    rank: student.rank === null ? null : { id: student.rank.id, name: student.rank.name },
    balance: student.currency,
    earned: student.totalEarned,
    activities: {
      completed,
      total,
      percent: completionPercent(completed, total),
    },
    badges: student.badges.map((badge) => ({
      id: badge.id,
      name: badge.name,
      isSecret: badge.isSecret,
    })),
    items: {
      owned,
      purchased: student.items.purchasedCount,
      used: student.items.usedCount,
    },
  };
}

/** `completed/total (percent%)` — always includes the counts so a 0% is never a bare percent. */
export function formatParticipantActivityCounts(summary: ParticipantReportSummary): string {
  const { completed, total, percent } = summary.activities;
  return `${completed}/${total} (${percent}%)`;
}

/** `owned/purchased/used` item counts. */
export function formatParticipantItemCounts(summary: ParticipantReportSummary): string {
  return `${summary.items.owned}/${summary.items.purchased}/${summary.items.used}`;
}
