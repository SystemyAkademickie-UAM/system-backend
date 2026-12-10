import type { BadgeEntity } from '../database/entities/badge.entity';
import type { BadgeTierSummary } from './badge-tier-summary.type';

/**
 * Badge fields hidden from viewers who have not earned a secret badge yet.
 * `rarity`, `tierId`, and `tier` are intentionally NOT listed: students may see
 * the badge tier (name and colour) of a secret badge.
 */
type SecretBadgeField =
  | 'name'
  | 'educationalDescription'
  | 'icon'
  | 'storyDescription'
  | 'rewardAmount'
  | 'globalDiscountType'
  | 'globalDiscountValue';

/**
 * Badge read-model returned by badge mutation endpoints.
 */
export type BadgeWithTier = Omit<BadgeEntity, 'tier'> & {
  tier: BadgeTierSummary | null;
};

/**
 * Badge read-model returned by badge listing endpoints.
 * For an unrevealed secret badge every {@link SecretBadgeField} is `null` and `isRevealed` is `false`;
 * `rarity`, `tierId`, and `tier` stay visible so the client can show the badge tier and colour.
 */
export type VisibleBadge = Omit<BadgeEntity, SecretBadgeField | 'tier'> & {
  [Field in SecretBadgeField]: BadgeEntity[Field] | null;
} & {
  tier: BadgeTierSummary | null;
  isRevealed: boolean;
};
