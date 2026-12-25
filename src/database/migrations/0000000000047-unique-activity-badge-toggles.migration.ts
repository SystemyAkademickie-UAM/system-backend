import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
DELETE FROM analytics.activity_backlog a
USING analytics.activity_backlog b
WHERE a.id > b.id
  AND a.group_id IS NOT DISTINCT FROM b.group_id
  AND a.account_id IS NOT DISTINCT FROM b.account_id
  AND a.activity_id IS NOT DISTINCT FROM b.activity_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_activity_backlog_group_account_activity
  ON analytics.activity_backlog (group_id, account_id, activity_id);

DELETE FROM gamification.earned_badges a
USING gamification.earned_badges b
WHERE a.id > b.id
  AND a.enrollment_id IS NOT DISTINCT FROM b.enrollment_id
  AND a.badge_id IS NOT DISTINCT FROM b.badge_id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_earned_badges_enrollment_badge
  ON gamification.earned_badges (enrollment_id, badge_id);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS gamification.uq_earned_badges_enrollment_badge;
DROP INDEX IF EXISTS analytics.uq_activity_backlog_group_account_activity;
`.trim();

export class UniqueActivityBadgeToggles0000000000047 implements MigrationInterface {
  name = 'UniqueActivityBadgeToggles0000000000047';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
