import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
ALTER TABLE education.group_templates
  ADD COLUMN IF NOT EXISTS published_at timestamp without time zone DEFAULT NULL;

UPDATE education.group_templates
SET published_at = created_at
WHERE is_public = true AND published_at IS NULL;

ALTER TABLE auth.organizations
  ADD COLUMN IF NOT EXISTS template_auto_delete_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE auth.organizations
  ADD COLUMN IF NOT EXISTS template_auto_delete_after_days integer NOT NULL DEFAULT 30;

ALTER TABLE auth.organizations
  DROP CONSTRAINT IF EXISTS organizations_template_auto_delete_after_days_check;

ALTER TABLE auth.organizations
  ADD CONSTRAINT organizations_template_auto_delete_after_days_check
  CHECK (template_auto_delete_after_days >= 1 AND template_auto_delete_after_days <= 3650);
`.trim();

const DOWN_SQL = `
ALTER TABLE auth.organizations
  DROP CONSTRAINT IF EXISTS organizations_template_auto_delete_after_days_check;

ALTER TABLE auth.organizations
  DROP COLUMN IF EXISTS template_auto_delete_after_days;

ALTER TABLE auth.organizations
  DROP COLUMN IF EXISTS template_auto_delete_enabled;

ALTER TABLE education.group_templates
  DROP COLUMN IF EXISTS published_at;
`.trim();

/**
 * Migration 040 — adds `published_at` on `education.group_templates` and
 * per-organization gallery template auto-delete settings on `auth.organizations`.
 */
export class GroupTemplateGalleryRetention0000000000040 implements MigrationInterface {
  name = 'GroupTemplateGalleryRetention0000000000040';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
