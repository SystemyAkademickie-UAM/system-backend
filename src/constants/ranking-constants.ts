export const RANKING_CRITERION_TYPES = [
  'currency_target',
  'rank_target',
  'badges_target',
  'activities_target',
  'currency_race',
  'rank_race',
  'badges_race',
  'activities_race',
] as const;

export type RankingCriterionType = (typeof RANKING_CRITERION_TYPES)[number];

export const RANKING_TARGET_CRITERIA: readonly RankingCriterionType[] = [
  'currency_target',
  'rank_target',
  'badges_target',
  'activities_target',
];

export const RANKING_TIME_RACE_CRITERIA: readonly RankingCriterionType[] = [
  'currency_race',
  'rank_race',
  'badges_race',
  'activities_race',
];

export const RANKING_RACE_STATUSES = [
  'scheduled',
  'active',
  'finished_awarded',
  'finished_no_rewards',
] as const;

export type RankingRaceStatus = (typeof RANKING_RACE_STATUSES)[number];

export const RANKING_FINISH_REASONS = [
  'criterion_reached',
  'time_ended',
  'manual_awarded',
  'manual_no_rewards',
] as const;

export type RankingFinishReason = (typeof RANKING_FINISH_REASONS)[number];

export const RANKING_ALLOWED_WINNER_COUNTS = [1, 3] as const;
export type RankingWinnerCount = (typeof RANKING_ALLOWED_WINNER_COUNTS)[number];

export const RANKING_TITLE_MAX_LENGTH = 120;
export const RANKING_DESCRIPTION_MAX_LENGTH = 2000;
export const RANKING_LEADERBOARD_PAGE_SIZE_DEFAULT = 10;
export const RANKING_HISTORY_PAGE_SIZE_DEFAULT = 10;
export const RANKING_PAGE_SIZE_MAX = 50;

/** Sends upcoming / ending-soon reminders when within 24 hours of the event. */
export const RANKING_REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isRankingTargetCriterion(criterion: RankingCriterionType): boolean {
  return RANKING_TARGET_CRITERIA.includes(criterion);
}

export function isRankingTimeRaceCriterion(criterion: RankingCriterionType): boolean {
  return RANKING_TIME_RACE_CRITERIA.includes(criterion);
}

export function isRankingFinishedStatus(status: RankingRaceStatus): boolean {
  return status === 'finished_awarded' || status === 'finished_no_rewards';
}
