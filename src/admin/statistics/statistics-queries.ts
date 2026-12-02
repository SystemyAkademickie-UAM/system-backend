import { PRIVATE_ORGANIZATION_ID } from '../../constants/organization-constants';
import { LECTURER_ROLE_NAME, STUDENT_ROLE_NAME, ADMINISTRATOR_ROLE_NAME, SUPER_ROLE_NAME } from '../../constants/role-name-constants';
import {
  STATISTICS_MONTH_DAYS,
  STATISTICS_SIGN_IN_KIND,
  STATISTICS_SLOW_ROUTE_MIN_REQUESTS,
  STATISTICS_STORED_TIMESTAMP_ZONE,
  STATISTICS_TARGET_GROUPS_PER_TEACHER,
  STATISTICS_TIMEZONE,
  STATISTICS_WEEK_DAYS,
} from '../../constants/statistics-constants';

const SUPER = SUPER_ROLE_NAME;
const LECTURER = LECTURER_ROLE_NAME;
const ZONE = STATISTICS_TIMEZONE;
const STORED_ZONE = STATISTICS_STORED_TIMESTAMP_ZONE;
const WARSAW_DATE = `((eula_accepted_at AT TIME ZONE '${STORED_ZONE}') AT TIME ZONE '${ZONE}')::date`;

/** statistics:q1-unique-users */
export const STATISTICS_UNIQUE_USERS_SQL = `
SELECT COUNT(DISTINCT user_id)::int AS unique_users
FROM analytics.user_daily_activity
WHERE day BETWEEN $1::date AND $2::date
  AND role <> '${SUPER}'
  AND ($3::int IS NULL OR organization_id = $3)
`.trim();

/** statistics:q1b-users-by-role */
export const STATISTICS_USERS_BY_ROLE_SQL = `
SELECT role, COUNT(DISTINCT user_id)::int AS users
FROM analytics.user_daily_activity
WHERE day BETWEEN $1::date AND $2::date AND role <> '${SUPER}'
  AND ($3::int IS NULL OR organization_id = $3)
GROUP BY role ORDER BY role
`.trim();

/** statistics:q1c-sign-ins */
export const STATISTICS_SIGN_INS_SQL = `
SELECT COUNT(DISTINCT actor_user_id)::int AS unique_logged_in_users,
       COUNT(*)::int AS sign_in_events
FROM analytics.organization_log
WHERE kind = '${STATISTICS_SIGN_IN_KIND}'
  AND occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz
  AND COALESCE(role_name, '') <> '${SUPER}'
  AND ($3::int IS NULL OR organization_id = $3)
`.trim();

/** statistics:q2-request-totals */
export const STATISTICS_REQUEST_TOTALS_SQL = `
SELECT COALESCE(SUM(requests), 0)::bigint AS requests,
       COALESCE(SUM(total_duration_ms), 0)::bigint AS total_duration_ms,
       COALESCE(MAX(max_duration_ms), 0)::int AS max_duration_ms,
       COALESCE(MAX(peak_in_flight), 0)::int AS peak_in_flight,
       COALESCE(MAX(distinct_users), 0)::int AS peak_distinct_users,
       COALESCE(SUM(requests) FILTER (WHERE status_class = 5), 0)::bigint AS errors_5xx,
       COALESCE(SUM(requests) FILTER (WHERE status_class = 4), 0)::bigint AS errors_4xx,
       COALESCE(SUM(le_50), 0)::bigint AS le_50,
       COALESCE(SUM(le_100), 0)::bigint AS le_100,
       COALESCE(SUM(le_250), 0)::bigint AS le_250,
       COALESCE(SUM(le_500), 0)::bigint AS le_500,
       COALESCE(SUM(le_1000), 0)::bigint AS le_1000,
       COALESCE(SUM(le_2000), 0)::bigint AS le_2000,
       COALESCE(SUM(gt_2000), 0)::bigint AS gt_2000
FROM analytics.http_request_stats
WHERE bucket_start >= $1::timestamptz AND bucket_start < $2::timestamptz
`.trim();

/** statistics:q2b-request-series */
export const STATISTICS_REQUEST_SERIES_SQL = `
SELECT date_trunc($3, bucket_start AT TIME ZONE '${ZONE}') AT TIME ZONE '${ZONE}' AS period_start,
       SUM(requests)::bigint AS requests,
       SUM(total_duration_ms)::bigint AS total_duration_ms,
       MAX(max_duration_ms)::int AS max_duration_ms,
       SUM(requests) FILTER (WHERE status_class = 5)::bigint AS errors_5xx
FROM analytics.http_request_stats
WHERE bucket_start >= $1::timestamptz AND bucket_start < $2::timestamptz
GROUP BY 1 ORDER BY 1
`.trim();

/** statistics:q2b-request-buckets */
export const STATISTICS_REQUEST_BUCKET_SERIES_SQL = `
SELECT bucket_start AS period_start,
       SUM(requests)::bigint AS requests,
       SUM(total_duration_ms)::bigint AS total_duration_ms,
       MAX(max_duration_ms)::int AS max_duration_ms,
       SUM(requests) FILTER (WHERE status_class = 5)::bigint AS errors_5xx
FROM analytics.http_request_stats
WHERE bucket_start >= $1::timestamptz AND bucket_start < $2::timestamptz
GROUP BY bucket_start ORDER BY bucket_start
`.trim();

/** statistics:q2c-slow-routes */
export const STATISTICS_SLOW_ROUTES_SQL = `
SELECT method, route,
       SUM(requests)::bigint AS requests,
       ROUND(SUM(total_duration_ms)::numeric / NULLIF(SUM(requests), 0), 1) AS average_ms,
       MAX(max_duration_ms)::int AS max_ms,
       SUM(requests) FILTER (WHERE status_class = 5)::bigint AS errors_5xx
FROM analytics.http_request_stats
WHERE bucket_start >= $1::timestamptz AND bucket_start < $2::timestamptz
GROUP BY method, route
HAVING SUM(requests) >= ${STATISTICS_SLOW_ROUTE_MIN_REQUESTS}
ORDER BY average_ms DESC NULLS LAST
LIMIT $3
`.trim();

/** statistics:q2d-peak-window */
export const STATISTICS_PEAK_WINDOW_SQL = `
SELECT bucket_start,
       SUM(requests)::bigint AS requests,
       ROUND(SUM(total_duration_ms)::numeric / NULLIF(SUM(requests), 0), 1) AS average_ms,
       MAX(max_duration_ms)::int AS max_ms,
       MAX(peak_in_flight)::int AS peak_in_flight,
       MAX(distinct_users)::int AS distinct_users
FROM analytics.http_request_stats
WHERE bucket_start >= $1::timestamptz AND bucket_start < $2::timestamptz
GROUP BY bucket_start
ORDER BY SUM(requests) DESC
LIMIT 1
`.trim();

/** statistics:q3-active-snapshot */
export const STATISTICS_ACTIVE_SNAPSHOT_SQL = `
SELECT
  COUNT(DISTINCT user_id) FILTER (WHERE day = $1::date)::int AS dau,
  COUNT(DISTINCT user_id) FILTER (WHERE day > $1::date - ${STATISTICS_WEEK_DAYS})::int AS wau,
  COUNT(DISTINCT user_id) FILTER (WHERE day > $1::date - ${STATISTICS_MONTH_DAYS})::int AS mau
FROM analytics.user_daily_activity
WHERE day > $1::date - ${STATISTICS_MONTH_DAYS} AND day <= $1::date AND role <> '${SUPER}'
  AND ($2::int IS NULL OR organization_id = $2)
`.trim();

/** statistics:q4-activity-series */
export const STATISTICS_ACTIVITY_SERIES_SQL = `
WITH days AS (
  SELECT d::date AS day FROM generate_series($1::date, $2::date, interval '1 day') d
), act AS (
  SELECT day, COUNT(DISTINCT user_id)::int AS active_users
  FROM analytics.user_daily_activity
  WHERE day BETWEEN $1::date AND $2::date AND role <> '${SUPER}' AND ($3::int IS NULL OR organization_id = $3)
  GROUP BY day
), logins AS (
  SELECT (occurred_at AT TIME ZONE '${ZONE}')::date AS day,
         COUNT(*)::int AS logins, COUNT(DISTINCT actor_user_id)::int AS unique_logins
  FROM analytics.organization_log
  WHERE kind = '${STATISTICS_SIGN_IN_KIND}' AND COALESCE(role_name, '') <> '${SUPER}'
    AND (occurred_at AT TIME ZONE '${ZONE}')::date BETWEEN $1::date AND $2::date
    AND ($3::int IS NULL OR organization_id = $3)
  GROUP BY 1
), regs AS (
  SELECT ${WARSAW_DATE} AS day, COUNT(*)::int AS registrations
  FROM auth.users u
  WHERE eula_accepted_at IS NOT NULL
    AND ${WARSAW_DATE} BETWEEN $1::date AND $2::date
    AND ($3::int IS NULL OR EXISTS (SELECT 1 FROM auth.accounts a WHERE a.user_id = u.id AND a.organization_id = $3))
  GROUP BY 1
)
SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
       COALESCE(act.active_users, 0) AS active_users,
       COALESCE(logins.logins, 0) AS logins,
       COALESCE(logins.unique_logins, 0) AS unique_logins,
       COALESCE(regs.registrations, 0) AS registrations
FROM days
LEFT JOIN act USING (day) LEFT JOIN logins USING (day) LEFT JOIN regs USING (day)
ORDER BY days.day
`.trim();

/** statistics:teacher-groups */
const TEACHER_GROUP_CTE = `
WITH grp AS (
  SELECT gr.id, gr.name, gr.created_at, acc.user_id AS teacher_user_id, acc.organization_id,
         (SELECT COUNT(*) FROM gamification.enrollments e WHERE e.group_id = gr.id)::int AS students,
         (gr.created_at >= $1::timestamptz AND gr.created_at < $2::timestamptz) AS created_in_window,
         (EXISTS (SELECT 1 FROM analytics.organization_log ol
                   WHERE ol.group_id = gr.id AND ol.occurred_at >= $1::timestamptz AND ol.occurred_at < $2::timestamptz)
          OR EXISTS (SELECT 1 FROM analytics.backlog b
                   WHERE b.group_id = gr.id AND b.date >= $1::timestamptz AND b.date < $2::timestamptz)
          OR EXISTS (SELECT 1 FROM analytics.activity_backlog ab
                   WHERE ab.group_id = gr.id AND ab.date >= $1::timestamptz AND ab.date < $2::timestamptz)) AS active_in_window
  FROM education.groups gr
  JOIN auth.accounts acc ON acc.id = gr.teacher_account_id AND acc.role = '${LECTURER}'
  WHERE ($3::int IS NULL OR acc.organization_id = $3)
    AND (gr.created_at IS NULL OR gr.created_at < $2::timestamptz)
), flagged AS (
  SELECT *, (students >= $4::int AND (created_in_window OR active_in_window)) AS qualifies FROM grp
)`.trim();

/** Groups for the teachers on one page. `$5` is an int array of user ids. */
export const STATISTICS_TEACHER_GROUPS_FOR_USERS_SQL = `
${TEACHER_GROUP_CTE}
SELECT f.id AS group_id, f.name AS group_name, f.created_at, f.teacher_user_id, f.organization_id,
       o.name AS organization_name, f.students, f.active_in_window, f.qualifies,
       u.name AS teacher_name, u.surname AS teacher_surname, u.email AS teacher_email
FROM flagged f
JOIN auth.users u ON u.id = f.teacher_user_id
JOIN auth.organizations o ON o.id = f.organization_id
WHERE f.teacher_user_id = ANY($5::int[])
ORDER BY f.teacher_user_id, f.id
`.trim();

const TEACHER_PER_USER = `
per_user AS (
  SELECT f.teacher_user_id,
         COUNT(*)::int AS groups_total,
         COUNT(*) FILTER (WHERE f.qualifies)::int AS groups_qualifying,
         COALESCE(SUM(f.students) FILTER (WHERE f.qualifies), 0)::int AS students_in_qualifying,
         MIN(u.name) AS teacher_name,
         MIN(u.surname) AS teacher_surname,
         MIN(u.email) AS teacher_email,
         jsonb_agg(DISTINCT jsonb_build_object('id', o.id, 'name', o.name)) AS organizations
  FROM flagged f
  JOIN auth.users u ON u.id = f.teacher_user_id
  JOIN auth.organizations o ON o.id = f.organization_id
  GROUP BY f.teacher_user_id
)`.trim();

/** One lecturer per row, with qualifying-group counts and no per-group detail. */
export const STATISTICS_TEACHER_SUMMARY_SQL = `
${TEACHER_GROUP_CTE}, ${TEACHER_PER_USER}
SELECT * FROM per_user
ORDER BY groups_qualifying DESC, groups_total DESC, teacher_user_id
`.trim();

/**
 * One lecturer per row, already limited to the requested page.
 * `onlyQualifying` chooses a fixed predicate. It is not request text.
 */
export function buildTeacherPageSql(onlyQualifying: boolean): string {
  const predicate = onlyQualifying ? `WHERE groups_qualifying >= ${STATISTICS_TARGET_GROUPS_PER_TEACHER}` : '';
  return `${TEACHER_GROUP_CTE}, ${TEACHER_PER_USER}
SELECT * FROM per_user
${predicate}
ORDER BY groups_qualifying DESC, groups_total DESC, teacher_user_id
LIMIT $5 OFFSET $6`.trim();
}

/**
 * How many lecturers match the same predicate as {@link buildTeacherPageSql}.
 */
export function buildTeacherCountSql(onlyQualifying: boolean): string {
  const predicate = onlyQualifying ? `WHERE groups_qualifying >= ${STATISTICS_TARGET_GROUPS_PER_TEACHER}` : '';
  return `${TEACHER_GROUP_CTE}, ${TEACHER_PER_USER}
SELECT COUNT(*)::int AS total FROM per_user
${predicate}`.trim();
}

/** statistics:q10-gamification */
export const STATISTICS_GAMIFICATION_SQL = `
SELECT kind, COUNT(*)::int AS events
FROM analytics.organization_log
WHERE kind IN ('activity_completed','badge_earned','shop_purchase','rank_up','item_used','student_joined','post_added','stage_added')
  AND occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz
  AND ($3::int IS NULL OR organization_id = $3)
GROUP BY kind ORDER BY events DESC
`.trim();

/** statistics:coverage-requests */
export const STATISTICS_COVERAGE_REQUESTS_SQL = `
SELECT MIN(bucket_start) AS since FROM analytics.http_request_stats
`.trim();

/** statistics:coverage-activity */
export const STATISTICS_COVERAGE_ACTIVITY_SQL = `
SELECT MIN(day) AS since FROM analytics.user_daily_activity
`.trim();

/** statistics:coverage-sign-ins */
export const STATISTICS_COVERAGE_SIGN_INS_SQL = `
SELECT MIN(occurred_at) AS since FROM analytics.organization_log WHERE kind = '${STATISTICS_SIGN_IN_KIND}'
`.trim();

/** statistics:q7-database */
export const STATISTICS_DATABASE_STATS_SQL = `
SELECT pg_database_size(current_database())::bigint AS db_size_bytes,
       pg_postmaster_start_time() AS pg_started_at,
       (SELECT numbackends FROM pg_stat_database WHERE datname = current_database()) AS db_connections,
       version() AS pg_version
`.trim();

/** statistics:overview-organizations */
export const STATISTICS_OVERVIEW_ORGANIZATIONS_SQL = `
SELECT COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE is_active)::int AS active
FROM auth.organizations
WHERE ($1::int IS NULL OR id = $1)
`.trim();

/** statistics:overview-users */
export const STATISTICS_OVERVIEW_USERS_SQL = `
SELECT COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE registration_completed)::int AS registration_completed,
       COUNT(*) FILTER (WHERE profile_submitted_at IS NOT NULL)::int AS profile_submitted
FROM auth.users u
WHERE ($1::int IS NULL OR EXISTS (
  SELECT 1 FROM auth.accounts a WHERE a.user_id = u.id AND a.organization_id = $1
))
`.trim();

/** statistics:overview-accounts */
export const STATISTICS_OVERVIEW_ACCOUNTS_SQL = `
SELECT role, COUNT(*)::int AS accounts
FROM auth.accounts
WHERE ($1::int IS NULL OR organization_id = $1)
GROUP BY role
`.trim();

/** statistics:overview-groups */
export const STATISTICS_OVERVIEW_GROUPS_SQL = `
SELECT COUNT(*)::int AS total,
       COUNT(*) FILTER (
         WHERE EXISTS (SELECT 1 FROM gamification.enrollments e WHERE e.group_id = g.id)
       )::int AS with_students
FROM education.groups g
JOIN auth.accounts acc ON acc.id = g.teacher_account_id
WHERE ($1::int IS NULL OR acc.organization_id = $1)
`.trim();

/** statistics:overview-enrollments */
export const STATISTICS_OVERVIEW_ENROLLMENTS_SQL = `
SELECT COUNT(*)::int AS total
FROM gamification.enrollments e
JOIN education.groups g ON g.id = e.group_id
JOIN auth.accounts acc ON acc.id = g.teacher_account_id
WHERE ($1::int IS NULL OR acc.organization_id = $1)
`.trim();

/** statistics:overview-storage */
export const STATISTICS_OVERVIEW_STORAGE_SQL = `
SELECT COALESCE(SUM(size), 0)::bigint AS drive_bytes
FROM services.drive
WHERE ($1::int IS NULL OR organization_id = $1)
`.trim();

/** statistics:teacher-last-seen */
export const STATISTICS_TEACHER_LAST_SEEN_SQL = `
SELECT user_id, MAX(last_seen_at) AS last_activity_at
FROM analytics.user_daily_activity
WHERE user_id = ANY($1::int[])
GROUP BY user_id
`.trim();

export const STATISTICS_ORGANIZATION_SORT_COLUMNS = {
  activeUsers: 'active_users',
  name: 'o.name',
  students: 'students',
  groups: 'groups',
} as const;

export type StatisticsOrganizationSort = keyof typeof STATISTICS_ORGANIZATION_SORT_COLUMNS;

/**
 * Organization table. Sort column and direction come from the allow-list, never from raw request text.
 */
export function buildOrganizationListSql(sort: StatisticsOrganizationSort, orderAscending: boolean): string {
  const sortColumn = STATISTICS_ORGANIZATION_SORT_COLUMNS[sort];
  const direction = orderAscending ? 'ASC' : 'DESC';
  return `
SELECT o.id, o.name, o.is_active, o.login_method, o.account_limit,
       o.storage_quota_bytes::bigint AS storage_quota_bytes,
       COUNT(a.id) FILTER (WHERE a.role = '${STUDENT_ROLE_NAME}')::int AS students,
       COUNT(a.id) FILTER (WHERE a.role = '${LECTURER_ROLE_NAME}')::int AS lecturers,
       COUNT(a.id) FILTER (WHERE a.role = '${ADMINISTRATOR_ROLE_NAME}')::int AS administrators,
       COUNT(a.id)::int AS accounts_total,
       (SELECT COUNT(*) FROM education.groups g JOIN auth.accounts t ON t.id = g.teacher_account_id
         WHERE t.organization_id = o.id)::int AS groups,
       (SELECT COALESCE(SUM(d.size), 0) FROM services.drive d WHERE d.organization_id = o.id)::bigint AS drive_bytes,
       (SELECT COUNT(DISTINCT u.user_id) FROM analytics.user_daily_activity u
         WHERE u.organization_id = o.id AND u.day BETWEEN $1::date AND $2::date AND u.role <> '${SUPER}')::int AS active_users,
       (SELECT MAX(u.last_seen_at) FROM analytics.user_daily_activity u WHERE u.organization_id = o.id) AS last_activity_at
FROM auth.organizations o
LEFT JOIN auth.accounts a ON a.organization_id = o.id
WHERE ($3::int IS NULL OR o.id = $3)
  AND ($4::boolean OR o.is_active)
  AND ($5::boolean OR o.id <> ${PRIVATE_ORGANIZATION_ID})
GROUP BY o.id
ORDER BY ${sortColumn} ${direction}, o.id
LIMIT $6 OFFSET $7
`.trim();
}

/** statistics:organizations-count */
export const STATISTICS_ORGANIZATIONS_COUNT_SQL = `
SELECT COUNT(*)::int AS total
FROM auth.organizations o
WHERE ($1::int IS NULL OR o.id = $1)
  AND ($2::boolean OR o.is_active)
  AND ($3::boolean OR o.id <> ${PRIVATE_ORGANIZATION_ID})
`.trim();
