import type { MigrationInterface, QueryRunner } from 'typeorm';

const UP_SQL = `
CREATE TABLE IF NOT EXISTS gamification.badge_tiers (
  id serial PRIMARY KEY,
  group_id integer NOT NULL REFERENCES education.groups(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL,
  color varchar(7) NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  default_key varchar(20) NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS badge_tiers_group_lower_name_uidx
  ON gamification.badge_tiers (group_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS badge_tiers_group_default_key_uidx
  ON gamification.badge_tiers (group_id, default_key)
  WHERE default_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS badge_tiers_group_order_idx
  ON gamification.badge_tiers (group_id, display_order, id);

ALTER TABLE gamification.badges
  ADD COLUMN IF NOT EXISTS tier_id integer NULL;

ALTER TABLE gamification.badges
  DROP CONSTRAINT IF EXISTS badges_tier_id_fkey;

ALTER TABLE gamification.badges
  ADD CONSTRAINT badges_tier_id_fkey
  FOREIGN KEY (tier_id) REFERENCES gamification.badge_tiers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS badges_tier_id_idx
  ON gamification.badges (tier_id);

INSERT INTO gamification.badge_tiers (group_id, name, color, display_order, default_key)
SELECT g.id, defaults.name, defaults.color, defaults.display_order, defaults.default_key
FROM education.groups g
CROSS JOIN (
  VALUES
    ('Zwykła', '#00eeff', 0, 'common'),
    ('Niezwykła', '#ddff00', 1, 'uncommon'),
    ('Rzadka', '#ff9142', 2, 'rare'),
    ('Epicka', '#e486db', 3, 'epic')
) AS defaults(name, color, display_order, default_key)
WHERE NOT EXISTS (
  SELECT 1 FROM gamification.badge_tiers existing WHERE existing.group_id = g.id
)
ON CONFLICT DO NOTHING;

UPDATE gamification.badges b
SET tier_id = bt.id
FROM gamification.badge_tiers bt
WHERE b.tier_id IS NULL
  AND b.group_id = bt.group_id
  AND bt.default_key = COALESCE(NULLIF(LOWER(TRIM(b.rarity)), ''), 'common');

UPDATE gamification.badges b
SET tier_id = fallback.id
FROM LATERAL (
  SELECT bt.id
  FROM gamification.badge_tiers bt
  WHERE bt.group_id = b.group_id
  ORDER BY bt.display_order ASC, bt.id ASC
  LIMIT 1
) fallback
WHERE b.tier_id IS NULL
  AND b.group_id IS NOT NULL;
`.trim();

const DOWN_SQL = `
DROP INDEX IF EXISTS gamification.badges_tier_id_idx;

ALTER TABLE gamification.badges
  DROP CONSTRAINT IF EXISTS badges_tier_id_fkey;

ALTER TABLE gamification.badges
  DROP COLUMN IF EXISTS tier_id;

DROP INDEX IF EXISTS gamification.badge_tiers_group_order_idx;
DROP INDEX IF EXISTS gamification.badge_tiers_group_default_key_uidx;
DROP INDEX IF EXISTS gamification.badge_tiers_group_lower_name_uidx;

DROP TABLE IF EXISTS gamification.badge_tiers;
`.trim();

/**
 * Migration 041 — creates per-group badge tiers (`gamification.badge_tiers`),
 * links `gamification.badges.tier_id`, seeds the four default tiers for existing
 * groups, and backfills `tier_id` from existing `rarity` values.
 */
export class BadgeTiers0000000000041 implements MigrationInterface {
  name = 'BadgeTiers0000000000041';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
