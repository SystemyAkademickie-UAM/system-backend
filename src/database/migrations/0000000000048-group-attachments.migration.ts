import type { MigrationInterface, QueryRunner } from 'typeorm';

// allow-destructive: widen services.drive.mime_type from varchar(4) to varchar(64) so image/webp fits

const UP_SQL = `
ALTER TABLE services.drive ALTER COLUMN mime_type TYPE varchar(64);

CREATE TABLE IF NOT EXISTS services.group_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id integer NOT NULL REFERENCES education.groups(id) ON DELETE CASCADE,
  organization_id integer NOT NULL,
  uploader_user_id integer,
  original_filename character varying(255) NOT NULL,
  stored_key uuid NOT NULL UNIQUE,
  mime_type character varying(127) NOT NULL,
  extension character varying(10) NOT NULL,
  size_bytes bigint NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_attachments_group_id
  ON services.group_attachments (group_id);

CREATE INDEX IF NOT EXISTS idx_group_attachments_organization_id
  ON services.group_attachments (organization_id);

ALTER TABLE services.drive
  ADD COLUMN IF NOT EXISTS group_id integer REFERENCES education.groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_drive_group_id
  ON services.drive (group_id);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS services.idx_drive_group_id;
ALTER TABLE services.drive DROP COLUMN IF EXISTS group_id;
DROP INDEX IF EXISTS services.idx_group_attachments_organization_id;
DROP INDEX IF EXISTS services.idx_group_attachments_group_id;
DROP TABLE IF EXISTS services.group_attachments;
`.trim();

export class GroupAttachments0000000000048 implements MigrationInterface {
  name = 'GroupAttachments0000000000048';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
