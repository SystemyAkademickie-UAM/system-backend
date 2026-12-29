/**
 * Parameterized aggregate SQL queries for a single course group (`$1` = internalGroupId).
 * All queries return aggregate or anonymized numeric values without exposing student identities.
 */

export const GROUP_STATS_ECONOMY_SQL = `
SELECT
  COUNT(e.id)::int AS enrolled_students,
  COALESCE(SUM(COALESCE(s.total_earned, 0)), 0)::bigint AS total_earned,
  COALESCE(SUM(COALESCE(s.currency, 0)), 0)::bigint AS total_current_balance,
  COALESCE(SUM(GREATEST(COALESCE(s.total_earned, 0) - COALESCE(s.currency, 0), 0)), 0)::bigint AS total_spent,
  COALESCE(ROUND(AVG(COALESCE(s.total_earned, 0))::numeric, 1), 0)::float8 AS average_earned,
  COALESCE(ROUND(AVG(COALESCE(s.currency, 0))::numeric, 1), 0)::float8 AS average_balance,
  COALESCE(ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY COALESCE(s.total_earned, 0))::numeric, 1), 0)::float8 AS median_earned,
  COALESCE(MAX(COALESCE(s.currency, 0)), 0)::bigint AS max_current_balance,
  COALESCE(MAX(COALESCE(s.total_earned, 0)), 0)::bigint AS max_total_earned,
  COUNT(s.rank_id) FILTER (WHERE s.rank_id IS NOT NULL)::int AS assigned_students,
  COALESCE(ROUND(AVG(COALESCE(s.lives, 0))::numeric, 1), 0)::float8 AS average_lives,
  COUNT(e.id) FILTER (WHERE COALESCE(s.lives, 0) <= 0)::int AS students_with_zero_lives,
  COUNT(e.id) FILTER (WHERE $2::int IS NOT NULL AND COALESCE(s.lives, 0) >= $2::int)::int AS students_with_full_lives
FROM gamification.enrollments e
LEFT JOIN gamification.student_stats s ON s.enrollment_id = e.id
WHERE e.group_id = $1
`.trim();

export const GROUP_STATS_ENGAGEMENT_SQL = `
WITH group_events AS (
  SELECT ab.account_id, ab.date AS occurred_at
  FROM analytics.activity_backlog ab
  JOIN gamification.enrollments e
    ON e.group_id = ab.group_id AND e.student_account_id = ab.account_id
  WHERE ab.group_id = $1
    AND ab.date >= NOW() - INTERVAL '30 days'
  UNION ALL
  SELECT b.account_id, b.date AS occurred_at
  FROM analytics.backlog b
  JOIN gamification.enrollments e
    ON e.group_id = b.group_id AND e.student_account_id = b.account_id
  WHERE b.group_id = $1
    AND b.type IN ('SHOP_PURCHASE', 'ITEM_USED', 'ACTIVITY_COMPLETED', 'BADGE_EARNED', 'STUDENT_JOINED')
    AND b.date >= NOW() - INTERVAL '30 days'
)
SELECT
  COUNT(DISTINCT account_id) FILTER (WHERE occurred_at >= NOW() - INTERVAL '7 days')::int AS active_last_7_days,
  COUNT(DISTINCT account_id)::int AS active_last_30_days,
  (SELECT COUNT(*)::int FROM education.posts WHERE group_id = $1 AND is_published = true) AS posts_published
FROM group_events
`.trim();

export const GROUP_STATS_BADGES_SUMMARY_SQL = `
WITH group_earned AS (
  SELECT eb.enrollment_id, eb.badge_id
  FROM gamification.earned_badges eb
  JOIN gamification.enrollments e ON e.id = eb.enrollment_id
  JOIN gamification.badges b ON b.id = eb.badge_id
  WHERE e.group_id = $1
    AND b.group_id = $1
    AND b.is_published = true
),
per_student AS (
  SELECT enrollment_id, COUNT(*)::int AS cnt
  FROM group_earned
  GROUP BY enrollment_id
)
SELECT
  (SELECT COUNT(*)::int FROM gamification.badges WHERE group_id = $1 AND is_published = true) AS total_available,
  (SELECT COUNT(*)::int FROM group_earned) AS total_earned,
  (SELECT COUNT(DISTINCT badge_id)::int FROM group_earned) AS unique_badges_earned,
  (SELECT COUNT(*)::int FROM per_student) AS students_with_badge,
  COALESCE((SELECT MAX(cnt)::int FROM per_student), 0) AS max_earned_by_single_student
`.trim();

export const GROUP_STATS_BADGES_BY_TIER_SQL = `
SELECT
  bt.id AS tier_id,
  bt.name AS tier_name,
  bt.default_key AS default_key,
  bt.color AS color,
  COUNT(DISTINCT b.id)::int AS available_count,
  COUNT(eb.id)::int AS earned_count
FROM gamification.badge_tiers bt
LEFT JOIN gamification.badges b
  ON b.tier_id = bt.id AND b.group_id = $1 AND b.is_published = true
LEFT JOIN (
  SELECT eb_inner.id, eb_inner.badge_id
  FROM gamification.earned_badges eb_inner
  JOIN gamification.enrollments e ON e.id = eb_inner.enrollment_id
  WHERE e.group_id = $1
) eb ON eb.badge_id = b.id
WHERE bt.group_id = $1
GROUP BY bt.id, bt.name, bt.default_key, bt.color, bt.display_order
ORDER BY bt.display_order ASC, bt.id ASC
`.trim();

export const GROUP_STATS_BADGES_TOP_SQL = `
SELECT
  b.id AS badge_id,
  CASE WHEN b.is_secret THEN NULL ELSE b.name END AS name,
  b.is_secret AS is_secret,
  COUNT(eb.id)::int AS earned_count
FROM gamification.badges b
LEFT JOIN (
  SELECT eb_inner.id, eb_inner.badge_id
  FROM gamification.earned_badges eb_inner
  JOIN gamification.enrollments e ON e.id = eb_inner.enrollment_id
  WHERE e.group_id = $1
) eb ON eb.badge_id = b.id
WHERE b.group_id = $1
  AND b.is_published = true
GROUP BY b.id, b.name, b.is_secret
HAVING COUNT(eb.id) > 0
ORDER BY earned_count DESC, b.id ASC
LIMIT 5
`.trim();

export const GROUP_STATS_SHOP_SUMMARY_SQL = `
WITH shop_events AS (
  SELECT
    type,
    SUBSTRING(value FROM '"price"\\s*:\\s*([0-9]+)')::bigint AS parsed_price,
    (value ~ '"isExtraLife"\\s*:\\s*true') AS is_extra_life
  FROM analytics.backlog
  WHERE group_id = $1
    AND type IN ('SHOP_PURCHASE', 'ITEM_USED')
),
held_items AS (
  SELECT COALESCE(SUM(ei.quantity), 0)::bigint AS held_qty
  FROM gamification.earned_items ei
  JOIN gamification.enrollments e ON e.id = ei.enrollment_id
  WHERE e.group_id = $1
    AND ei.quantity > 0
)
SELECT
  (SELECT COUNT(*)::int FROM gamification.items WHERE group_id = $1 AND is_published = true) AS published_items,
  COUNT(*) FILTER (WHERE type = 'SHOP_PURCHASE')::int AS total_purchased,
  COUNT(*) FILTER (WHERE type = 'ITEM_USED')::int AS total_used,
  (SELECT held_qty FROM held_items)::bigint AS currently_held,
  COALESCE(SUM(parsed_price) FILTER (WHERE type = 'SHOP_PURCHASE'), 0)::bigint AS total_currency_spent,
  COUNT(*) FILTER (WHERE type = 'SHOP_PURCHASE' AND is_extra_life)::int AS extra_lives_purchased
FROM shop_events
`.trim();

export const GROUP_STATS_SHOP_TOP_SQL = `
WITH parsed_purchases AS (
  SELECT SUBSTRING(b.value FROM '"itemId"\\s*:\\s*([0-9]+)')::int AS item_id
  FROM analytics.backlog b
  WHERE b.group_id = $1
    AND b.type = 'SHOP_PURCHASE'
    AND b.value IS NOT NULL
)
SELECT
  i.id AS item_id,
  i.name AS name,
  i.is_extra_life AS is_extra_life,
  COUNT(*)::int AS purchase_count
FROM parsed_purchases p
JOIN gamification.items i ON i.id = p.item_id AND i.group_id = $1
WHERE p.item_id IS NOT NULL
  AND (i.is_published = true OR i.is_extra_life = true)
GROUP BY i.id, i.name, i.is_extra_life
ORDER BY purchase_count DESC, i.id ASC
LIMIT 5
`.trim();

export const GROUP_STATS_ACTIVITIES_SUMMARY_SQL = `
WITH visible_stages AS (
  SELECT id
  FROM education.stages
  WHERE group_id = $1 AND visibility_status > 0
),
visible_activities AS (
  SELECT a.id
  FROM education.activities a
  JOIN visible_stages s ON s.id = a.stage_id
  WHERE a.is_visible = true
),
group_completions AS (
  SELECT ab.account_id, ab.activity_id
  FROM analytics.activity_backlog ab
  JOIN gamification.enrollments e
    ON e.group_id = ab.group_id AND e.student_account_id = ab.account_id
  JOIN visible_activities va ON va.id = ab.activity_id
  WHERE ab.group_id = $1
),
per_student AS (
  SELECT account_id, COUNT(DISTINCT activity_id)::int AS cnt
  FROM group_completions
  GROUP BY account_id
)
SELECT
  (SELECT COUNT(*)::int FROM visible_stages) AS total_stages,
  (SELECT COUNT(*)::int FROM visible_activities) AS total_activities,
  (SELECT COUNT(*)::int FROM group_completions) AS total_completions,
  COALESCE((SELECT MAX(cnt)::int FROM per_student), 0) AS max_completed_by_single_student
`.trim();

export const GROUP_STATS_STAGES_BREAKDOWN_SQL = `
WITH visible_stages AS (
  SELECT id, name, display_order
  FROM education.stages
  WHERE group_id = $1 AND visibility_status > 0
)
SELECT
  s.id AS stage_id,
  s.name AS name,
  COUNT(DISTINCT a.id)::int AS activities_count,
  COUNT(ab.id)::int AS completions_count
FROM visible_stages s
LEFT JOIN education.activities a
  ON a.stage_id = s.id AND a.is_visible = true
LEFT JOIN (
  SELECT ab_inner.id, ab_inner.activity_id
  FROM analytics.activity_backlog ab_inner
  JOIN gamification.enrollments e
    ON e.group_id = ab_inner.group_id AND e.student_account_id = ab_inner.account_id
  WHERE ab_inner.group_id = $1
) ab ON ab.activity_id = a.id
GROUP BY s.id, s.name, s.display_order
ORDER BY s.display_order ASC NULLS LAST, s.id ASC
`.trim();

export const GROUP_STATS_RANKS_DISTRIBUTION_SQL = `
SELECT
  r.id AS rank_id,
  r.name AS name,
  r.required_points AS required_points,
  COUNT(e.id)::int AS students_count
FROM gamification.ranks r
LEFT JOIN gamification.student_stats s ON s.rank_id = r.id
LEFT JOIN gamification.enrollments e
  ON e.id = s.enrollment_id AND e.group_id = $1
WHERE r.group_id = $1
GROUP BY r.id, r.name, r.required_points
ORDER BY r.required_points ASC, r.id ASC
`.trim();

/**
 * Lecturer-only per-student statistics breakdown (`$1` = internalGroupId).
 * NEVER exposed to student callers regardless of query flags.
 */
export const GROUP_STATS_STUDENT_NAMES_SQL = `
WITH visible_activities AS (
  SELECT a.id
  FROM education.activities a
  JOIN education.stages s ON s.id = a.stage_id
  WHERE s.group_id = $1
    AND s.visibility_status > 0
    AND a.is_visible = true
),
completed_per_account AS (
  SELECT ab.account_id, COUNT(DISTINCT ab.activity_id)::int AS completed_count
  FROM analytics.activity_backlog ab
  JOIN visible_activities va ON va.id = ab.activity_id
  WHERE ab.group_id = $1
  GROUP BY ab.account_id
),
badges_per_enrollment AS (
  SELECT eb.enrollment_id, COUNT(*)::int AS badges_count
  FROM gamification.earned_badges eb
  JOIN gamification.badges b ON b.id = eb.badge_id
  WHERE b.group_id = $1
    AND b.is_published = true
  GROUP BY eb.enrollment_id
),
purchases_per_account AS (
  SELECT b.account_id, COUNT(*)::int AS purchases_count
  FROM analytics.backlog b
  WHERE b.group_id = $1
    AND b.type = 'SHOP_PURCHASE'
  GROUP BY b.account_id
)
SELECT
  a.id AS account_id,
  u.name AS name,
  u.surname AS surname,
  u.nickname AS nickname,
  COALESCE(s.currency, 0)::bigint AS current_balance,
  COALESCE(s.total_earned, 0)::bigint AS total_earned,
  r.name AS rank_name,
  COALESCE(cpa.completed_count, 0)::int AS completed_activities,
  COALESCE(bpe.badges_count, 0)::int AS earned_badges,
  COALESCE(ppa.purchases_count, 0)::int AS purchases_count,
  s.lives AS lives
FROM gamification.enrollments e
JOIN auth.accounts a ON a.id = e.student_account_id
JOIN auth.users u ON u.id = a.user_id
LEFT JOIN gamification.student_stats s ON s.enrollment_id = e.id
LEFT JOIN gamification.ranks r ON r.id = s.rank_id
LEFT JOIN completed_per_account cpa ON cpa.account_id = a.id
LEFT JOIN badges_per_enrollment bpe ON bpe.enrollment_id = e.id
LEFT JOIN purchases_per_account ppa ON ppa.account_id = a.id
WHERE e.group_id = $1
ORDER BY COALESCE(s.total_earned, 0) DESC, u.surname ASC NULLS LAST, u.name ASC NULLS LAST, a.id ASC
`.trim();
