import type { GroupStatisticsResponseBody } from '../../groups/statistics/group-statistics.types';

/**
 * Group statistics as stored in a downloaded report.
 * `cacheTtlSeconds` is a live-API hint and is omitted from files.
 */
export type GroupReportStatistics = Omit<GroupStatisticsResponseBody, 'cacheTtlSeconds'>;

/** Drops the cache TTL so a file does not claim a live cache window. */
export function toGroupReportStatistics(body: GroupStatisticsResponseBody): GroupReportStatistics {
  return {
    groupId: body.groupId,
    generatedAt: body.generatedAt,
    currencyMeta: body.currencyMeta,
    members: body.members,
    currency: body.currency,
    badges: body.badges,
    shop: body.shop,
    activities: body.activities,
    ranks: body.ranks,
    lives: body.lives,
  };
}
