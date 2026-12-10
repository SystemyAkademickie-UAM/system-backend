import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

import {
  GAMIFICATION_BADGE_TIER_COLOR_MAX_LENGTH,
  GAMIFICATION_BADGE_TIER_DEFAULT_KEY_MAX_LENGTH,
  GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH,
} from '../../constants/database-entity-constants';
import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';

/**
 * Per-group badge tier (rarity / quality level) definition (`gamification.badge_tiers`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'badge_tiers' })
export class BadgeTierEntity {
  @PrimaryGeneratedColumn()
  id: number;

  /** FK to `education.groups.id`. */
  @Column({ name: 'group_id', type: 'integer', nullable: false })
  groupId: number;

  @Column({ name: 'name', type: 'varchar', length: GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH, nullable: false })
  name: string;

  /** 6-digit lowercase HEX color (`#rrggbb`) that controls badge styling. */
  @Column({ name: 'color', type: 'varchar', length: GAMIFICATION_BADGE_TIER_COLOR_MAX_LENGTH, nullable: false })
  color: string;

  @Column({ name: 'display_order', type: 'integer', nullable: false, default: 0 })
  displayOrder: number;

  /** Optional legacy rarity key (`common`/`uncommon`/`rare`/`epic`) for default-seeded tiers. */
  @Column({
    name: 'default_key',
    type: 'varchar',
    length: GAMIFICATION_BADGE_TIER_DEFAULT_KEY_MAX_LENGTH,
    nullable: true,
  })
  defaultKey: string | null;
}
