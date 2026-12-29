import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
CREATE TABLE IF NOT EXISTS education.hidden_groups (
  id serial PRIMARY KEY,
  account_id integer NOT NULL REFERENCES auth.accounts(id) ON DELETE CASCADE,
  group_id integer NOT NULL REFERENCES education.groups(id) ON DELETE CASCADE,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS hidden_groups_account_group_uidx
  ON education.hidden_groups (account_id, group_id);

CREATE INDEX IF NOT EXISTS hidden_groups_account_id_idx
  ON education.hidden_groups (account_id);

CREATE INDEX IF NOT EXISTS hidden_groups_group_id_idx
  ON education.hidden_groups (group_id);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS education.hidden_groups_group_id_idx;
DROP INDEX IF EXISTS education.hidden_groups_account_id_idx;
DROP INDEX IF EXISTS education.hidden_groups_account_group_uidx;
DROP TABLE IF EXISTS education.hidden_groups;
`.trim();

/**
 * Migration 050 — creates per-account hidden group preferences (`education.hidden_groups`).
 */
export class HiddenGroups0000000000050 implements MigrationInterface {
  name = 'HiddenGroups0000000000050';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
