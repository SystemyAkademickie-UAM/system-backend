import { BadgeEntity } from '../database/entities/badge.entity';
import { BadgeTierEntity } from '../database/entities/badge-tier.entity';
import { toVisibleBadge } from './to-visible-badge';

function buildTier(overrides: Partial<BadgeTierEntity> = {}): BadgeTierEntity {
  return Object.assign(new BadgeTierEntity(), {
    id: 14,
    groupId: 7,
    name: 'Lśniąca',
    color: '#e486db',
    displayOrder: 3,
    defaultKey: 'epic',
    ...overrides,
  });
}

function buildBadge(overrides: Partial<BadgeEntity> = {}): BadgeEntity {
  return Object.assign(new BadgeEntity(), {
    id: 5,
    groupId: 7,
    name: 'Ukryty mistrz',
    educationalDescription: 'Za 10 aktywności z rzędu',
    icon: '🦉',
    storyDescription: 'Legenda głosi…',
    rewardAmount: 42,
    rarity: 'epic',
    tierId: 14,
    tier: buildTier(),
    isPublished: true,
    publishedAt: null,
    globalDiscountType: 'percent',
    globalDiscountValue: 10,
    isSecret: false,
    ...overrides,
  });
}

describe('toVisibleBadge', () => {
  it('returns a regular badge with mapped tier summary and marked as revealed', () => {
    const inputBadge = buildBadge();
    const actual = toVisibleBadge({ badge: inputBadge, canSeeSecret: false });
    expect(actual).toEqual({
      ...inputBadge,
      tier: { id: 14, name: 'Lśniąca', color: '#e486db', displayOrder: 3 },
      isRevealed: true,
    });
  });

  it('reveals a secret badge when the viewer can see it', () => {
    const inputBadge = buildBadge({ isSecret: true });
    const actual = toVisibleBadge({ badge: inputBadge, canSeeSecret: true });
    expect(actual).toEqual({
      ...inputBadge,
      tier: { id: 14, name: 'Lśniąca', color: '#e486db', displayOrder: 3 },
      isRevealed: true,
    });
  });

  it('masks secret badge details while keeping rarity, tierId, and tier colour visible', () => {
    const inputBadge = buildBadge({ isSecret: true });
    const actual = toVisibleBadge({ badge: inputBadge, canSeeSecret: false });
    expect(actual).toEqual({
      id: 5,
      groupId: 7,
      name: null,
      educationalDescription: null,
      icon: null,
      storyDescription: null,
      rewardAmount: null,
      rarity: 'epic',
      tierId: 14,
      tier: { id: 14, name: 'Lśniąca', color: '#e486db', displayOrder: 3 },
      isPublished: true,
      publishedAt: null,
      globalDiscountType: null,
      globalDiscountValue: null,
      isSecret: true,
      isRevealed: false,
    });
  });

  it('returns null tier summary when no tier relation is loaded', () => {
    const inputBadge = buildBadge({ tierId: null, tier: null });
    const actual = toVisibleBadge({ badge: inputBadge, canSeeSecret: true });
    expect(actual.tier).toBeNull();
    expect(actual.tierId).toBeNull();
  });

  it('does not mutate the source entity when masking', () => {
    const inputBadge = buildBadge({ isSecret: true });
    toVisibleBadge({ badge: inputBadge, canSeeSecret: false });
    expect(inputBadge.name).toBe('Ukryty mistrz');
    expect(inputBadge.rewardAmount).toBe(42);
  });
});
