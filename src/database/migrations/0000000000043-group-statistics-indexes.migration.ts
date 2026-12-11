import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
CREATE INDEX IF NOT EXISTS idx_enrollments_group_id
  ON gamification.enrollments (group_id);
CREATE INDEX IF NOT EXISTS idx_earned_badges_enrollment_id
  ON gamification.earned_badges (enrollment_id);
CREATE INDEX IF NOT EXISTS idx_earned_items_enrollment_id
  ON gamification.earned_items (enrollment_id);
CREATE INDEX IF NOT EXISTS idx_backlog_group_type
  ON analytics.backlog (group_id, type);
CREATE INDEX IF NOT EXISTS idx_activity_backlog_group_date
  ON analytics.activity_backlog (group_id, date);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS analytics.idx_activity_backlog_group_date;
DROP INDEX IF EXISTS analytics.idx_backlog_group_type;
DROP INDEX IF EXISTS gamification.idx_earned_items_enrollment_id;
DROP INDEX IF EXISTS gamification.idx_earned_badges_enrollment_id;
DROP INDEX IF EXISTS gamification.idx_enrollments_group_id;
`.trim();

/**
 * Migration 043 — adds covering indexes for group statistics aggregation queries.
 */
export class GroupStatisticsIndexes0000000000043 implements MigrationInterface {
  name = 'GroupStatisticsIndexes0000000000043';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
