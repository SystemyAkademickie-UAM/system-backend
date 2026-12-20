import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 029 — adds `earned_at` timestamp column to `gamification.earned_badges`.
 */
export class EarnedBadgeTimestamp0000000000029 implements MigrationInterface {
  name = 'EarnedBadgeTimestamp0000000000029';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE gamification.earned_badges
        ADD COLUMN IF NOT EXISTS earned_at timestamptz DEFAULT NOW() NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE gamification.earned_badges
        DROP COLUMN IF EXISTS earned_at
    `);
  }
}
