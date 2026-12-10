import { BadgeRarity } from '../database/entities/badge.entity';

/** Strict 6-digit hexadecimal CSS color pattern (`#RRGGBB`). */
export const BADGE_TIER_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** Maximum number of custom and default badge tiers allowed in a single group. */
export const BADGE_TIERS_MAX_PER_GROUP = 50;

/** Minimum allowed `displayOrder` value for a badge tier. */
export const BADGE_TIER_DISPLAY_ORDER_MIN = 0;

/** Maximum allowed `displayOrder` value for a badge tier. */
export const BADGE_TIER_DISPLAY_ORDER_MAX = 10000;

/** Seed definition for one of the four default per-group badge tiers. */
export interface DefaultBadgeTierSeed {
  readonly defaultKey: BadgeRarity;
  readonly name: string;
  readonly color: string;
  readonly displayOrder: number;
}

/**
 * Default badge tiers created automatically for every course group.
 * Lecturers may freely rename, recolor, reorder, or delete these tiers.
 */
export const DEFAULT_BADGE_TIERS: readonly DefaultBadgeTierSeed[] = [
  { defaultKey: BadgeRarity.COMMON, name: 'Zwykła', color: '#00eeff', displayOrder: 0 },
  { defaultKey: BadgeRarity.UNCOMMON, name: 'Niezwykła', color: '#ddff00', displayOrder: 1 },
  { defaultKey: BadgeRarity.RARE, name: 'Rzadka', color: '#ff9142', displayOrder: 2 },
  { defaultKey: BadgeRarity.EPIC, name: 'Epicka', color: '#e486db', displayOrder: 3 },
];
