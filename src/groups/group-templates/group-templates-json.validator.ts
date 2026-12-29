import { BadRequestException } from '@nestjs/common';

import { POST_CONTENT_MAX_LENGTH } from '../../constants/post-constants';
import type {
  GroupTemplateActivity,
  GroupTemplateBadge,
  GroupTemplateBadgeTier,
  GroupTemplateData,
  GroupTemplateGroupSettings,
  GroupTemplateItem,
  GroupTemplateItemCategory,
  GroupTemplatePost,
  GroupTemplateRank,
  GroupTemplateShopListing,
  GroupTemplateShopListingBadgePromotion,
  GroupTemplateShopListingRankPromotion,
  GroupTemplateStage,
} from './group-template-data.interface';

export const GROUP_TEMPLATE_JSON_FORMAT = 'maq-group-templates' as const;
export const GROUP_TEMPLATE_JSON_FORMAT_VERSION = 1 as const;
export const MAX_IMPORT_TEMPLATES_COUNT = 100;
export const MAX_TEMPLATE_ITEMS_PER_SECTION = 200;

export interface ExportedGroupTemplateItem {
  name: string;
  description: string | null;
  isPublic: boolean;
  data: GroupTemplateData;
}

export interface GroupTemplatesExportPayload {
  format: typeof GROUP_TEMPLATE_JSON_FORMAT;
  formatVersion: typeof GROUP_TEMPLATE_JSON_FORMAT_VERSION;
  exportedAt: string;
  scope: 'public' | 'my' | 'selection';
  count: number;
  templates: ExportedGroupTemplateItem[];
}

export interface ImportedTemplateSummary {
  id: number;
  name: string;
  isPublic: boolean;
}

export interface SkippedTemplateSummary {
  name: string;
  reason: 'duplicate';
}

export interface ImportGroupTemplatesResult {
  importedCount: number;
  skippedCount: number;
  imported: ImportedTemplateSummary[];
  skipped: SkippedTemplateSummary[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readRequiredString(value: unknown, context: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BadRequestException(`${context} must be a non-empty string`);
  }
  return value.trim();
}

function readStringWithDefault(value: unknown, context: string, fallback = ''): string {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${context} must be a string`);
  }
  return value;
}

function readNullableString(value: unknown, context: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new BadRequestException(`${context} must be a string or null`);
  }
  return value;
}

function readRequiredInt(value: unknown, context: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new BadRequestException(`${context} must be an integer`);
  }
  return value;
}

function readNullableInt(value: unknown, context: string): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new BadRequestException(`${context} must be an integer or null`);
  }
  return value;
}

function readRequiredBoolean(value: unknown, context: string, fallback?: boolean): boolean {
  if (value === undefined && fallback !== undefined) {
    return fallback;
  }
  if (typeof value !== 'boolean') {
    throw new BadRequestException(`${context} must be a boolean`);
  }
  return value;
}

function readArray(value: unknown, context: string, optionalEmpty = true): unknown[] {
  if (value === undefined || value === null) {
    if (optionalEmpty) {
      return [];
    }
    throw new BadRequestException(`${context} must be an array`);
  }
  if (!Array.isArray(value)) {
    throw new BadRequestException(`${context} must be an array`);
  }
  if (value.length > MAX_TEMPLATE_ITEMS_PER_SECTION) {
    throw new BadRequestException(
      `${context} exceeds maximum length of ${MAX_TEMPLATE_ITEMS_PER_SECTION}`,
    );
  }
  return value;
}

function sanitizeGroupSettings(rawGroup: unknown, prefix: string): GroupTemplateGroupSettings {
  if (!isPlainRecord(rawGroup)) {
    throw new BadRequestException(`${prefix}.group must be an object`);
  }
  return {
    name: readRequiredString(rawGroup.name, `${prefix}.group.name`),
    subjectName: readNullableString(rawGroup.subjectName, `${prefix}.group.subjectName`),
    imageRef: readNullableString(rawGroup.imageRef, `${prefix}.group.imageRef`),
    description: readNullableString(rawGroup.description, `${prefix}.group.description`),
    currency: readNullableString(rawGroup.currency, `${prefix}.group.currency`),
    currencyEmoji: readNullableString(rawGroup.currencyEmoji, `${prefix}.group.currencyEmoji`),
    lives: readNullableInt(rawGroup.lives, `${prefix}.group.lives`),
    startingLives: readNullableInt(rawGroup.startingLives, `${prefix}.group.startingLives`),
    livesIcon: readNullableString(rawGroup.livesIcon, `${prefix}.group.livesIcon`),
  };
}

function sanitizeBadgeTiers(rawTiers: unknown[], prefix: string): GroupTemplateBadgeTier[] {
  return rawTiers.map((entry, idx) => {
    const ctx = `${prefix}.badgeTiers[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    return {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`) ?? 0,
      name: readRequiredString(entry.name, `${ctx}.name`),
      color: readStringWithDefault(entry.color, `${ctx}.color`, '#859584'),
      displayOrder: readNullableInt(entry.displayOrder, `${ctx}.displayOrder`) ?? idx,
      defaultKey: readNullableString(entry.defaultKey, `${ctx}.defaultKey`),
    };
  });
}

function sanitizeBadges(rawBadges: unknown[], prefix: string): GroupTemplateBadge[] {
  return rawBadges.map((entry, idx) => {
    const ctx = `${prefix}.badges[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    const badge: GroupTemplateBadge = {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`),
      name: readRequiredString(entry.name, `${ctx}.name`),
      educationalDescription: readNullableString(
        entry.educationalDescription,
        `${ctx}.educationalDescription`,
      ),
      icon: readNullableString(entry.icon, `${ctx}.icon`),
      storyDescription: readNullableString(entry.storyDescription, `${ctx}.storyDescription`),
      rewardAmount: readNullableInt(entry.rewardAmount, `${ctx}.rewardAmount`),
      rarity: readStringWithDefault(entry.rarity, `${ctx}.rarity`, 'common'),
      globalDiscountType: readNullableString(entry.globalDiscountType, `${ctx}.globalDiscountType`),
      globalDiscountValue: readNullableInt(entry.globalDiscountValue, `${ctx}.globalDiscountValue`),
    };
    if (entry.tierId !== undefined) {
      badge.tierId = readNullableInt(entry.tierId, `${ctx}.tierId`);
    }
    if (entry.isSecret !== undefined) {
      badge.isSecret = readRequiredBoolean(entry.isSecret, `${ctx}.isSecret`);
    }
    return badge;
  });
}

function sanitizeRanks(rawRanks: unknown[], prefix: string): GroupTemplateRank[] {
  return rawRanks.map((entry, idx) => {
    const ctx = `${prefix}.ranks[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    let uniqueStoreItems: string[] | null = null;
    if (entry.uniqueStoreItems !== undefined && entry.uniqueStoreItems !== null) {
      if (!Array.isArray(entry.uniqueStoreItems)) {
        throw new BadRequestException(`${ctx}.uniqueStoreItems must be an array or null`);
      }
      uniqueStoreItems = entry.uniqueStoreItems.map((val, itemIdx) =>
        readStringWithDefault(val, `${ctx}.uniqueStoreItems[${itemIdx}]`),
      );
    }
    const rank: GroupTemplateRank = {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`),
      name: readRequiredString(entry.name, `${ctx}.name`),
      requiredPoints: readRequiredInt(entry.requiredPoints, `${ctx}.requiredPoints`),
      icon: readNullableString(entry.icon, `${ctx}.icon`),
      storyDescription: readNullableString(entry.storyDescription, `${ctx}.storyDescription`),
      uniqueStoreItems,
      globalDiscountType: readNullableString(entry.globalDiscountType, `${ctx}.globalDiscountType`),
      globalDiscountValue: readNullableInt(entry.globalDiscountValue, `${ctx}.globalDiscountValue`),
    };
    if (entry.educationalDescription !== undefined) {
      rank.educationalDescription = readNullableString(
        entry.educationalDescription,
        `${ctx}.educationalDescription`,
      );
    }
    return rank;
  });
}

function sanitizeItemCategories(
  rawCategories: unknown[],
  prefix: string,
): GroupTemplateItemCategory[] {
  return rawCategories.map((entry, idx) => {
    const ctx = `${prefix}.itemCategories[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    return {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`) ?? 0,
      name: readRequiredString(entry.name, `${ctx}.name`),
      description: readNullableString(entry.description, `${ctx}.description`),
      displayOrder: readNullableInt(entry.displayOrder, `${ctx}.displayOrder`),
      color: readNullableString(entry.color, `${ctx}.color`),
    };
  });
}

function sanitizeShopListing(
  rawListing: unknown,
  ctx: string,
): GroupTemplateShopListing | null {
  if (rawListing === undefined || rawListing === null) {
    return null;
  }
  if (!isPlainRecord(rawListing)) {
    throw new BadRequestException(`${ctx}.listing must be an object or null`);
  }
  const rankPromotionsRaw = readArray(rawListing.rankPromotions, `${ctx}.listing.rankPromotions`);
  const badgePromotionsRaw = readArray(rawListing.badgePromotions, `${ctx}.listing.badgePromotions`);

  const rankPromotions: GroupTemplateShopListingRankPromotion[] = rankPromotionsRaw.map(
    (rp, rpIdx) => {
      const rpCtx = `${ctx}.listing.rankPromotions[${rpIdx}]`;
      if (!isPlainRecord(rp)) {
        throw new BadRequestException(`${rpCtx} must be an object`);
      }
      return {
        rankId: readRequiredInt(rp.rankId, `${rpCtx}.rankId`),
        promotionType: readRequiredString(rp.promotionType, `${rpCtx}.promotionType`),
        value: readRequiredInt(rp.value, `${rpCtx}.value`),
      };
    },
  );

  const badgePromotions: GroupTemplateShopListingBadgePromotion[] = badgePromotionsRaw.map(
    (bp, bpIdx) => {
      const bpCtx = `${ctx}.listing.badgePromotions[${bpIdx}]`;
      if (!isPlainRecord(bp)) {
        throw new BadRequestException(`${bpCtx} must be an object`);
      }
      return {
        badgeId: readRequiredInt(bp.badgeId, `${bpCtx}.badgeId`),
        promotionType: readRequiredString(bp.promotionType, `${bpCtx}.promotionType`),
        value: readRequiredInt(bp.value, `${bpCtx}.value`),
      };
    },
  );

  const listing: GroupTemplateShopListing = {
    basePrice: readRequiredInt(rawListing.basePrice, `${ctx}.listing.basePrice`),
    stockQuantity: readNullableInt(rawListing.stockQuantity, `${ctx}.listing.stockQuantity`),
    perStudentLimit: readNullableInt(rawListing.perStudentLimit, `${ctx}.listing.perStudentLimit`),
    rankPromotions,
    badgePromotions,
  };
  if (rawListing.minPrice !== undefined && rawListing.minPrice !== null) {
    listing.minPrice = readRequiredInt(rawListing.minPrice, `${ctx}.listing.minPrice`);
  }
  return listing;
}

function sanitizeItems(rawItems: unknown[], prefix: string): GroupTemplateItem[] {
  return rawItems.map((entry, idx) => {
    const ctx = `${prefix}.items[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    return {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`) ?? 0,
      categoryId: readNullableInt(entry.categoryId, `${ctx}.categoryId`),
      imageRef: readNullableString(entry.imageRef, `${ctx}.imageRef`),
      name: readRequiredString(entry.name, `${ctx}.name`),
      storyDescription: readNullableString(entry.storyDescription, `${ctx}.storyDescription`),
      educationalDescription: readNullableString(
        entry.educationalDescription,
        `${ctx}.educationalDescription`,
      ),
      listing: sanitizeShopListing(entry.listing, ctx),
    };
  });
}

function sanitizePosts(rawPosts: unknown[], prefix: string): GroupTemplatePost[] {
  return rawPosts.map((entry, idx) => {
    const ctx = `${prefix}.posts[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    const content = readNullableString(entry.content, `${ctx}.content`);
    if (content !== null && content.length > POST_CONTENT_MAX_LENGTH) {
      throw new BadRequestException(
        `${ctx}.content exceeds maximum length of ${POST_CONTENT_MAX_LENGTH}`,
      );
    }
    return {
      title: readNullableString(entry.title, `${ctx}.title`),
      content,
    };
  });
}

function sanitizeActivities(rawActivities: unknown[], stageCtx: string): GroupTemplateActivity[] {
  return rawActivities.map((entry, idx) => {
    const ctx = `${stageCtx}.activities[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    const activity: GroupTemplateActivity = {
      name: readRequiredString(entry.name, `${ctx}.name`),
      currency: readRequiredInt(entry.currency, `${ctx}.currency`),
      educationalDescription: readStringWithDefault(
        entry.educationalDescription,
        `${ctx}.educationalDescription`,
        '',
      ),
      storyDescription: readStringWithDefault(
        entry.storyDescription,
        `${ctx}.storyDescription`,
        '',
      ),
    };
    if (entry.isVisible !== undefined) {
      activity.isVisible = readRequiredBoolean(entry.isVisible, `${ctx}.isVisible`);
    }
    return activity;
  });
}

function sanitizeStages(rawStages: unknown[], prefix: string): GroupTemplateStage[] {
  return rawStages.map((entry, idx) => {
    const ctx = `${prefix}.stages[${idx}]`;
    if (!isPlainRecord(entry)) {
      throw new BadRequestException(`${ctx} must be an object`);
    }
    const activitiesRaw = readArray(entry.activities, `${ctx}.activities`);
    const stage: GroupTemplateStage = {
      id: readRequiredInt(entry.id, `${ctx}.id`),
      groupId: readNullableInt(entry.groupId, `${ctx}.groupId`) ?? 0,
      name: readRequiredString(entry.name, `${ctx}.name`),
      activities: sanitizeActivities(activitiesRaw, ctx),
    };
    if (entry.displayOrder !== undefined) {
      stage.displayOrder = readNullableInt(entry.displayOrder, `${ctx}.displayOrder`);
    }
    return stage;
  });
}

/**
 * Validates and deeply clones an imported `GroupTemplateData` payload using a strict whitelist
 * so unknown fields and prototype keys are stripped before database persistence.
 */
export function validateAndSanitizeTemplateData(
  rawData: unknown,
  templateIndex: number,
): GroupTemplateData {
  const prefix = `templates[${templateIndex}].data`;
  if (!isPlainRecord(rawData)) {
    throw new BadRequestException(`${prefix} must be an object`);
  }

  const group = sanitizeGroupSettings(rawData.group, prefix);
  const badges = sanitizeBadges(readArray(rawData.badges, `${prefix}.badges`), prefix);
  const ranks = sanitizeRanks(readArray(rawData.ranks, `${prefix}.ranks`), prefix);
  const itemCategories = sanitizeItemCategories(
    readArray(rawData.itemCategories, `${prefix}.itemCategories`),
    prefix,
  );
  const items = sanitizeItems(readArray(rawData.items, `${prefix}.items`), prefix);
  const posts = sanitizePosts(readArray(rawData.posts, `${prefix}.posts`), prefix);
  const stages = sanitizeStages(readArray(rawData.stages, `${prefix}.stages`), prefix);

  const sanitized: GroupTemplateData = {
    group,
    badges,
    ranks,
    itemCategories,
    items,
    posts,
    stages,
  };

  if (rawData.badgeTiers !== undefined && rawData.badgeTiers !== null) {
    sanitized.badgeTiers = sanitizeBadgeTiers(
      readArray(rawData.badgeTiers, `${prefix}.badgeTiers`, false),
      prefix,
    );
  }

  return sanitized;
}

/**
 * Resolves a unique template name against `existingNamesLower` (mutating the set in-place).
 */
export function buildUniqueTemplateName(
  desiredName: string,
  existingNamesLower: Set<string>,
): string {
  const trimmed = desiredName.trim();
  const baseLower = trimmed.toLowerCase();
  if (!existingNamesLower.has(baseLower)) {
    existingNamesLower.add(baseLower);
    return trimmed;
  }

  let suffixIndex = 1;
  while (true) {
    const suffix = suffixIndex === 1 ? ' (import)' : ` (import ${suffixIndex})`;
    const candidate = `${trimmed}${suffix}`;
    const candidateLower = candidate.toLowerCase();
    if (!existingNamesLower.has(candidateLower)) {
      existingNamesLower.add(candidateLower);
      return candidate;
    }
    suffixIndex += 1;
  }
}
