import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
ALTER TABLE gamification.ranks
  ADD COLUMN IF NOT EXISTS educational_description text;
`.trim();

const DOWN_SQL = `
ALTER TABLE gamification.ranks
  DROP COLUMN IF EXISTS educational_description;
`.trim();

/**
 * Migration 051 — adds optional didactic description (`educational_description`) to `gamification.ranks`.
 */
export class RankEducationalDescription0000000000051 implements MigrationInterface {
  name = 'RankEducationalDescription0000000000051';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
