import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
CREATE TABLE IF NOT EXISTS gamification.item_gifts (
  id serial PRIMARY KEY,
  group_id integer NOT NULL REFERENCES education.groups(id) ON DELETE CASCADE,
  enrollment_id integer NOT NULL REFERENCES gamification.enrollments(id) ON DELETE CASCADE,
  item_id integer NOT NULL REFERENCES gamification.items(id) ON DELETE CASCADE,
  sender_account_id integer REFERENCES auth.accounts(id) ON DELETE SET NULL,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1 AND quantity <= 99),
  message text,
  item_name_snapshot character varying(255) NOT NULL,
  item_image_ref_snapshot character varying(255),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  claimed_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS idx_item_gifts_enrollment_unclaimed
  ON gamification.item_gifts (enrollment_id)
  WHERE claimed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_item_gifts_group_id
  ON gamification.item_gifts (group_id);
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS gamification.idx_item_gifts_group_id;
DROP INDEX IF EXISTS gamification.idx_item_gifts_enrollment_unclaimed;
DROP TABLE IF EXISTS gamification.item_gifts;
`.trim();

export class ItemGifts0000000000049 implements MigrationInterface {
  name = 'ItemGifts0000000000049';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
