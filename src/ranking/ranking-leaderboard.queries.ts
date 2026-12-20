import type { DataSource, EntityManager } from 'typeorm';

import type { RankingCriterionType } from '../constants/ranking-constants';
import type { RawLiveLeaderboardRow } from './ranking.types';

type QueryExecutor = Pick<DataSource | EntityManager, 'query'>;

function resolveScoreSql(criterionType: RankingCriterionType): {
  scoreExpr: string;
  orderBy: string;
} {
  switch (criterionType) {
    case 'currency_target':
    case 'currency_race':
      return {
        scoreExpr: 'COALESCE(ss.total_earned, 0)::int',
        orderBy: 'COALESCE(ss.total_earned, 0) DESC, e.id ASC',
      };
    case 'rank_target':
    case 'rank_race':
      return {
        scoreExpr: 'COALESCE(r.required_points, -1)::int',
        orderBy: 'COALESCE(r.required_points, -1) DESC, COALESCE(ss.total_earned, 0) DESC, e.id ASC',
      };
    case 'badges_target':
    case 'badges_race':
      return {
        scoreExpr: 'COALESCE(bc.badge_count, 0)::int',
        orderBy: 'COALESCE(bc.badge_count, 0) DESC, COALESCE(ss.total_earned, 0) DESC, e.id ASC',
      };
    case 'activities_target':
    case 'activities_race':
      return {
        scoreExpr: 'COALESCE(ac.activity_count, 0)::int',
        orderBy: 'COALESCE(ac.activity_count, 0) DESC, COALESCE(ss.total_earned, 0) DESC, e.id ASC',
      };
  }
}

/**
 * Fetches live enrolled-student metrics for a group sorted by the race's winning criterion.
 * The group lecturer (`g.teacher_account_id`) is explicitly excluded from every leaderboard.
 */
export async function fetchLiveLeaderboardRows(
  executor: QueryExecutor,
  groupId: number,
  criterionType: RankingCriterionType,
): Promise<RawLiveLeaderboardRow[]> {
  const { scoreExpr, orderBy } = resolveScoreSql(criterionType);
  const rows = await executor.query<Array<Record<string, unknown>>>(
    `SELECT
       e.id                                  AS "enrollmentId",
       e.student_account_id                  AS "studentAccountId",
       u.nickname                            AS "nickname",
       u.name                                AS "studentName",
       u.surname                             AS "studentSurname",
       av.image_url                          AS "avatarUrl",
       COALESCE(ss.total_earned, 0)::int     AS "totalEarned",
       COALESCE(bc.badge_count, 0)::int      AS "badgeCount",
       COALESCE(ac.activity_count, 0)::int   AS "activityCount",
       ss.rank_id                            AS "rankId",
       r.name                                AS "rankName",
       r.required_points::int                AS "rankPoints",
       ${scoreExpr}                          AS "scoreValue"
     FROM gamification.enrollments e
     JOIN education.groups g ON g.id = e.group_id
     JOIN auth.accounts a ON a.id = e.student_account_id
     JOIN auth.users u ON u.id = a.user_id
     LEFT JOIN auth.avatars av ON av.id = u.avatar_id
     LEFT JOIN gamification.student_stats ss ON ss.enrollment_id = e.id
     LEFT JOIN gamification.ranks r ON r.id = ss.rank_id AND r.group_id = e.group_id
     LEFT JOIN (
       SELECT eb.enrollment_id, COUNT(*)::int AS badge_count
       FROM gamification.earned_badges eb
       JOIN gamification.badges b ON b.id = eb.badge_id AND b.group_id = $1
       GROUP BY eb.enrollment_id
     ) bc ON bc.enrollment_id = e.id
     LEFT JOIN (
       SELECT ab.account_id, COUNT(DISTINCT ab.activity_id)::int AS activity_count
       FROM analytics.activity_backlog ab
       JOIN education.activities act ON act.id = ab.activity_id
       JOIN education.stages st ON st.id = act.stage_id AND st.group_id = $1
       WHERE ab.group_id = $1
       GROUP BY ab.account_id
     ) ac ON ac.account_id = e.student_account_id
     WHERE e.group_id = $1
       AND e.student_account_id <> g.teacher_account_id
     ORDER BY ${orderBy}`,
    [groupId],
  );

  return rows.map((row) => ({
    enrollmentId: Number(row.enrollmentId),
    studentAccountId: Number(row.studentAccountId),
    nickname: typeof row.nickname === 'string' ? row.nickname : null,
    studentName: typeof row.studentName === 'string' ? row.studentName : null,
    studentSurname: typeof row.studentSurname === 'string' ? row.studentSurname : null,
    avatarUrl: typeof row.avatarUrl === 'string' ? row.avatarUrl : null,
    totalEarned: Number(row.totalEarned ?? 0),
    badgeCount: Number(row.badgeCount ?? 0),
    activityCount: Number(row.activityCount ?? 0),
    rankId: row.rankId != null ? Number(row.rankId) : null,
    rankName: typeof row.rankName === 'string' ? row.rankName : null,
    rankPoints: row.rankPoints != null ? Number(row.rankPoints) : null,
    scoreValue: Number(row.scoreValue ?? 0),
  }));
}

export function hasStudentReachedTarget(
  row: RawLiveLeaderboardRow,
  race: {
    criterionType: RankingCriterionType;
    targetValue: number | null;
    targetRankId: number | null;
    targetRankPointsSnapshot: number | null;
  },
): boolean {
  switch (race.criterionType) {
    case 'currency_target':
      return race.targetValue != null && row.totalEarned >= race.targetValue;
    case 'badges_target':
      return race.targetValue != null && row.badgeCount >= race.targetValue;
    case 'activities_target':
      return race.targetValue != null && row.activityCount >= race.targetValue;
    case 'rank_target': {
      if (race.targetRankId != null && row.rankId === race.targetRankId) {
        return true;
      }
      if (race.targetRankPointsSnapshot != null && row.rankPoints != null) {
        return row.rankPoints >= race.targetRankPointsSnapshot;
      }
      return false;
    }
    default:
      return false;
  }
}

export function formatCriterionLabelPl(race: {
  criterionType: RankingCriterionType;
  targetValue: number | null;
  targetRankNameSnapshot: string | null;
  currencyName?: string | null;
}): string {
  switch (race.criterionType) {
    case 'currency_target': {
      const unit = race.currencyName?.trim() || 'waluty';
      return `Uzyskanie ${race.targetValue ?? 0} ${unit}`;
    }
    case 'rank_target':
      return `Uzyskanie rangi: ${race.targetRankNameSnapshot ?? 'wybrana ranga'}`;
    case 'badges_target':
      return `Zdobycie ${race.targetValue ?? 0} odznak`;
    case 'activities_target':
      return `Zaliczenie ${race.targetValue ?? 0} aktywności`;
    case 'currency_race':
      return 'Wyścig z czasem: waluta';
    case 'rank_race':
      return 'Wyścig z czasem: ranga';
    case 'badges_race':
      return 'Wyścig z czasem: odznaki';
    case 'activities_race':
      return 'Wyścig z czasem: aktywności';
  }
}
