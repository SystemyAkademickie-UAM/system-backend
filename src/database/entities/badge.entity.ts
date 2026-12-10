import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import {
  GAMIFICATION_BADGE_NAME_MAX_LENGTH,
  GAMIFICATION_ICON_MAX_LENGTH,
} from '../../constants/database-entity-constants';
import { GAMIFICATION_SCHEMA } from '../../constants/database-schema-constants';
import { BadgeTierEntity } from './badge-tier.entity';

/**
 * Badge definition for a course group (`gamification.badges`).
 */
@Entity({ schema: GAMIFICATION_SCHEMA, name: 'badges' })
export class BadgeEntity {
  @PrimaryGeneratedColumn()
  id: number;

  /** FK to `education.groups.id`. */
  @Column({ name: 'group_id', type: 'integer', nullable: true })
  groupId: number | null;

  @Column({ name: 'name', type: 'varchar', length: GAMIFICATION_BADGE_NAME_MAX_LENGTH, nullable: false })
  name: string;

  @Column({ name: 'educational_description', type: 'text', nullable: true })
  educationalDescription: string | null;

  @Column({ name: 'icon', type: 'varchar', length: GAMIFICATION_ICON_MAX_LENGTH, nullable: true })
  icon: string | null;

  @Column({ name: 'story_description', type: 'text', nullable: true })
  storyDescription: string | null;

  @Column({ name: 'reward_amount', type: 'integer', nullable: true, default: 0 })
  rewardAmount: number | null;

  @Column({ name: 'rarity', type: 'varchar', length: 20, default: 'common' })
  rarity: string;

  /** FK to `gamification.badge_tiers.id`. */
  @Column({ name: 'tier_id', type: 'integer', nullable: true })
  tierId: number | null;

  @ManyToOne(() => BadgeTierEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'tier_id' })
  tier?: BadgeTierEntity | null;

  /** Whether the badge is visible to students. */
  @Column({ name: 'is_published', type: 'boolean', default: false })
  isPublished: boolean;

  /** Set automatically by the backend when `isPublished` flips to `true`. */
  @Column({ name: 'published_at', type: 'timestamp', nullable: true })
  publishedAt: Date | null;

  /**
   * Secret badge: students see that it exists, but its details stay hidden
   * until they earn it (lecturers always see full details).
   */
  @Column({ name: 'is_secret', type: 'boolean', default: false })
  isSecret: boolean;

  @Column({ name: 'global_discount_type', type: 'varchar', length: 20, nullable: true })
  globalDiscountType: string | null;

  @Column({ name: 'global_discount_value', type: 'integer', nullable: true, default: 0 })
  globalDiscountValue: number | null;
}

export enum PromotionType {
  PERCENT = 'percent',
  FIXED = 'fixed',
}

export enum BadgeRarity {
  COMMON = 'common',
  UNCOMMON = 'uncommon',
  RARE = 'rare',
  EPIC = 'epic',
}
