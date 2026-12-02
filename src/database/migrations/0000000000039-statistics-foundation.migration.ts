import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
ALTER TABLE education.groups
  ADD COLUMN IF NOT EXISTS created_at timestamp with time zone;

UPDATE education.groups g
SET created_at = l.first_at
FROM (
  SELECT group_id, MIN(occurred_at) AS first_at
  FROM analytics.organization_log
  WHERE kind = 'group_created' AND group_id IS NOT NULL
  GROUP BY group_id
) l
WHERE g.id = l.group_id AND g.created_at IS NULL;

ALTER TABLE education.groups
  ALTER COLUMN created_at SET DEFAULT NOW();

CREATE TABLE IF NOT EXISTS analytics.http_request_stats (
  bucket_start      timestamp with time zone NOT NULL,
  method            character varying(10)    NOT NULL,
  route             character varying(200)   NOT NULL,
  status_class      smallint                 NOT NULL,
  requests          integer                  NOT NULL DEFAULT 0,
  total_duration_ms bigint                   NOT NULL DEFAULT 0,
  max_duration_ms   integer                  NOT NULL DEFAULT 0,
  peak_in_flight    integer                  NOT NULL DEFAULT 0,
  distinct_users    integer                  NOT NULL DEFAULT 0,
  le_50             integer                  NOT NULL DEFAULT 0,
  le_100            integer                  NOT NULL DEFAULT 0,
  le_250            integer                  NOT NULL DEFAULT 0,
  le_500            integer                  NOT NULL DEFAULT 0,
  le_1000           integer                  NOT NULL DEFAULT 0,
  le_2000           integer                  NOT NULL DEFAULT 0,
  gt_2000           integer                  NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_start, method, route, status_class),
  CONSTRAINT http_request_stats_status_class_check CHECK (status_class BETWEEN 1 AND 5)
);
CREATE INDEX IF NOT EXISTS idx_http_request_stats_bucket
  ON analytics.http_request_stats (bucket_start);

CREATE TABLE IF NOT EXISTS analytics.user_daily_activity (
  day             date                     NOT NULL,
  user_id         integer                  NOT NULL,
  organization_id integer                  NOT NULL DEFAULT 0,
  role            character varying(32)    NOT NULL DEFAULT '',
  request_count   integer                  NOT NULL DEFAULT 0,
  first_seen_at   timestamp with time zone NOT NULL DEFAULT NOW(),
  last_seen_at    timestamp with time zone NOT NULL DEFAULT NOW(),
  PRIMARY KEY (day, user_id, organization_id, role)
);
CREATE INDEX IF NOT EXISTS idx_user_daily_activity_user
  ON analytics.user_daily_activity (user_id, day);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS analytics.idx_user_daily_activity_user;
DROP TABLE IF EXISTS analytics.user_daily_activity;
DROP INDEX IF EXISTS analytics.idx_http_request_stats_bucket;
DROP TABLE IF EXISTS analytics.http_request_stats;
ALTER TABLE education.groups DROP COLUMN IF EXISTS created_at;
`.trim();

/**
 * Migration 039 — request timing, daily user activity, and group creation time.
 * `user_daily_activity` has no foreign key to `auth.users` so the unique-user evidence survives account deletion.
 */
export class StatisticsFoundation0000000000039 implements MigrationInterface {
  name = 'StatisticsFoundation0000000000039';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
