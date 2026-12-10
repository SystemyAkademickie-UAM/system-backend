import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
ALTER TABLE gamification.enrollments
  ADD COLUMN IF NOT EXISTS bio varchar(500) NULL DEFAULT NULL;
`.trim();

const DOWN_SQL = `
ALTER TABLE gamification.enrollments
  DROP COLUMN IF EXISTS bio;
`.trim();

/**
 * Migration 042 — adds the per-group student profile bio column
 * (`gamification.enrollments.bio`).
 */
export class StudentProfileBio0000000000042 implements MigrationInterface {
  name = 'StudentProfileBio0000000000042';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
