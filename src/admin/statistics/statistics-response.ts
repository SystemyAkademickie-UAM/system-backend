import { STATISTICS_TIMEZONE } from '../../constants/statistics-constants';
import { readCount } from './statistics-numbers';
import type { ResolvedStatisticsRange } from './statistics-range';

export type StatisticsRangeBody = {
  from: string;
  to: string;
  timezone: string;
  semester: string | null;
  organizationId: number | null;
};

export type GamificationCounts = {
  activitiesCompleted: number;
  badgesEarned: number;
  shopPurchases: number;
  rankUps: number;
};

const GAMIFICATION_FIELDS = {
  activity_completed: 'activitiesCompleted',
  badge_earned: 'badgesEarned',
  shop_purchase: 'shopPurchases',
  rank_up: 'rankUps',
} as const;

/**
 * Echoes the window that was actually counted.
 */
export function toRangeBody(range: ResolvedStatisticsRange): StatisticsRangeBody {
  return {
    from: range.fromTs.toISOString(),
    to: range.toTs.toISOString(),
    timezone: STATISTICS_TIMEZONE,
    semester: range.semester,
    organizationId: range.organizationId,
  };
}

/**
 * Maps durable organization-log kinds onto the four gamification counters.
 */
export function readGamification(rows: ReadonlyArray<{ kind?: string; events?: unknown }>): GamificationCounts {
  const counts: GamificationCounts = {
    activitiesCompleted: 0,
    badgesEarned: 0,
    shopPurchases: 0,
    rankUps: 0,
  };
  for (const row of rows) {
    const field = GAMIFICATION_FIELDS[row.kind as keyof typeof GAMIFICATION_FIELDS];
    if (field) {
      counts[field] = readCount(row.events);
    }
  }
  return counts;
}
