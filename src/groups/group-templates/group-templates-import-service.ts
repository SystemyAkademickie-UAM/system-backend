import { ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';

import { ActivityEntity } from '../../database/entities/activity.entity';
import { BadgeEntity } from '../../database/entities/badge.entity';
import { BadgeTierEntity } from '../../database/entities/badge-tier.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { ItemCategoryEntity } from '../../database/entities/item-category.entity';
import { ItemEntity } from '../../database/entities/item.entity';
import { PostEntity } from '../../database/entities/post.entity';
import { RankEntity } from '../../database/entities/rank.entity';
import { ShopListingEntity } from '../../database/entities/shop-listing.entity';
import { StageEntity } from '../../database/entities/stage.entity';

import type { GroupTemplateBadgeTier, GroupTemplateData } from './group-template-data.interface';
import { mapLegacyBadgeDiscount, mapLegacyRankDiscount } from './group-template-legacy-discount';
import { BadgeTiersService } from '../../gamification/badge-tiers-service';
import { ShopItemsService } from '../../gamification/shop-items-service';
import { DEFAULT_BADGE_TIERS } from '../../constants/badge-tiers-constants';
import { EXTRA_LIFE_ITEM_NAME } from '../../constants/extra-life-constants';
@Injectable()
export class GroupTemplatesImportService {
  private readonly logger = new Logger(GroupTemplatesImportService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly shopItemsService: ShopItemsService,
    @Optional() private readonly badgeTiersService?: BadgeTiersService,
  ) {}

  async createGroupFromTemplate(
    templateId: number,
    lecturerAccountId: number,
    newGroupName: string,
    newSubjectName?: string,
  ): Promise<GroupEntity> {
    return this.dataSource.transaction(async (manager) => {
      // 1. Fetch template
      const template = await manager.findOne(GroupTemplateEntity, { where: { id: templateId } });
      if (!template) {
        throw new NotFoundException(`Group template ${templateId} not found`);
      }

      if (!template.isPublic && template.creatorAccountId !== lecturerAccountId) {
        throw new ForbiddenException(`Cannot import private template ${templateId}`);
      }

      const data = template.data as GroupTemplateData;

      // 2. Create the base group
      const groupPayload = data.group;
      const groupEntity = manager.create(GroupEntity, {
        teacherAccountId: lecturerAccountId,
        name: newGroupName,
        subjectName: newSubjectName ?? groupPayload.subjectName,
        imageRef: groupPayload.imageRef,
        description: groupPayload.description,
        currency: groupPayload.currency,
        currencyEmoji: groupPayload.currencyEmoji,
        lives: groupPayload.lives,
        startingLives: groupPayload.startingLives,
        livesIcon: groupPayload.livesIcon,
      });
      const savedGroup = await manager.save(GroupEntity, groupEntity);
      const newGroupId = savedGroup.id;

      await this.shopItemsService.ensureDefaultExtraLifeItem(newGroupId, manager);

      // 2b. Create Badge Tiers (from template or default 4 for legacy templates)
      const tierMapping = await this.importBadgeTiers(manager, newGroupId, data.badgeTiers);

      // 3. Create Badges & keep ID mapping
      const badgeIdMap = new Map<number, number>(); // old -> new
      for (const oldBadge of data.badges || []) {
        const badgeDiscount = mapLegacyBadgeDiscount(oldBadge);
        const mappedTierId =
          (oldBadge.tierId != null ? tierMapping.byOldId.get(oldBadge.tierId) : undefined)
          ?? tierMapping.byDefaultKey.get(oldBadge.rarity)
          ?? tierMapping.fallbackTierId;
        const badgeEntity = manager.create(BadgeEntity, {
          groupId: newGroupId,
          name: oldBadge.name,
          educationalDescription: oldBadge.educationalDescription,
          icon: oldBadge.icon,
          storyDescription: oldBadge.storyDescription,
          rewardAmount: oldBadge.rewardAmount,
          rarity: oldBadge.rarity,
          tierId: mappedTierId,
          globalDiscountType: badgeDiscount.globalDiscountType,
          globalDiscountValue: badgeDiscount.globalDiscountValue,
          isSecret: oldBadge.isSecret ?? false,
        });
        const savedBadge = await manager.save(BadgeEntity, badgeEntity);
        badgeIdMap.set(oldBadge.id, savedBadge.id);
      }

      // 4. Create Ranks & keep ID mapping
      const rankIdMap = new Map<number, number>(); // old -> new
      for (const oldRank of data.ranks || []) {
        const rankDiscount = mapLegacyRankDiscount(oldRank);
        const rankEntity = manager.create(RankEntity, {
          groupId: newGroupId,
          name: oldRank.name,
          requiredPoints: oldRank.requiredPoints,
          icon: oldRank.icon,
          storyDescription: oldRank.storyDescription,
          educationalDescription: oldRank.educationalDescription ?? null,
          uniqueStoreItems: oldRank.uniqueStoreItems, // raw strings, no ID mapping needed usually
          globalDiscountType: rankDiscount.globalDiscountType,
          globalDiscountValue: rankDiscount.globalDiscountValue,
        });
        const savedRank = await manager.save(RankEntity, rankEntity);
        rankIdMap.set(oldRank.id, savedRank.id);
      }

      // 5. Create Item Categories & keep ID mapping
      const categoryIdMap = new Map<number, number>(); // old -> new
      for (const oldCat of data.itemCategories || []) {
        const catEntity = manager.create(ItemCategoryEntity, {
          groupId: newGroupId,
          name: oldCat.name,
          description: oldCat.description,
          displayOrder: oldCat.displayOrder,
          color: oldCat.color ?? null,
        });
        const savedCat = await manager.save(ItemCategoryEntity, catEntity);
        categoryIdMap.set(oldCat.id, savedCat.id);
      }

      // 6. Create Items & Shop Listings
      for (const oldItem of data.items || []) {
        // Map category
        const newCategoryId = oldItem.categoryId ? categoryIdMap.get(oldItem.categoryId) ?? null : null;

        let savedItem: ItemEntity;
        let savedListing: ShopListingEntity | null = null;

        if (oldItem.name === EXTRA_LIFE_ITEM_NAME) {
          const existingItem = await manager.findOneOrFail(ItemEntity, { where: { groupId: newGroupId, isExtraLife: true } });
          existingItem.categoryId = newCategoryId;
          existingItem.imageRef = oldItem.imageRef;
          existingItem.storyDescription = oldItem.storyDescription ?? existingItem.storyDescription;
          existingItem.educationalDescription = oldItem.educationalDescription;
          savedItem = await manager.save(ItemEntity, existingItem);

          if (oldItem.listing) {
            const existingListing = await manager.findOneOrFail(ShopListingEntity, { where: { itemId: savedItem.id } });
            existingListing.basePrice = oldItem.listing.basePrice;
            existingListing.minPrice = oldItem.listing.minPrice ?? existingListing.minPrice ?? 0;
            existingListing.stockQuantity = oldItem.listing.stockQuantity;
            existingListing.perStudentLimit = oldItem.listing.perStudentLimit;
            savedListing = await manager.save(ShopListingEntity, existingListing);
          }
        } else {
          const itemEntity = manager.create(ItemEntity, {
            groupId: newGroupId,
            categoryId: newCategoryId,
            imageRef: oldItem.imageRef,
            name: oldItem.name,
            storyDescription: oldItem.storyDescription ?? null,
            educationalDescription: oldItem.educationalDescription,
          });
          savedItem = await manager.save(ItemEntity, itemEntity);

          // If it had a shop listing, create it
          if (oldItem.listing) {
            const listingEntity = manager.create(ShopListingEntity, {
              itemId: savedItem.id,
              basePrice: oldItem.listing.basePrice,
              minPrice: oldItem.listing.minPrice ?? 0,
              stockQuantity: oldItem.listing.stockQuantity,
              perStudentLimit: oldItem.listing.perStudentLimit,
            });
            savedListing = await manager.save(ShopListingEntity, listingEntity);
          }
        }

        if (savedListing && oldItem.listing) {
          // 6a. Rank Promotions
          for (const rp of oldItem.listing.rankPromotions || []) {
            const mappedRankId = rankIdMap.get(rp.rankId);
            if (mappedRankId) {
              await manager.query(
                `INSERT INTO gamification.shop_listing_rank_promotions (shop_listing_id, rank_id, promotion_type, value)
                 VALUES ($1, $2, $3, $4)`,
                [savedListing.id, mappedRankId, rp.promotionType, rp.value],
              );
            }
          }

          // 6b. Badge Promotions
          for (const bp of oldItem.listing.badgePromotions || []) {
            const mappedBadgeId = badgeIdMap.get(bp.badgeId);
            if (mappedBadgeId) {
              await manager.query(
                `INSERT INTO gamification.shop_listing_badge_promotions (shop_listing_id, badge_id, promotion_type, value)
                 VALUES ($1, $2, $3, $4)`,
                [savedListing.id, mappedBadgeId, bp.promotionType, bp.value],
              );
            }
          }
        }
      }

      // 7. Create Posts
      for (const oldPost of data.posts || []) {
        const postEntity = manager.create(PostEntity, {
          groupId: newGroupId,
          title: oldPost.title,
          content: oldPost.content,
        });
        await manager.save(PostEntity, postEntity);
      }

      // 8. Create Stages & Activities
      for (const oldStage of data.stages || []) {
        const stageEntity = manager.create(StageEntity, {
          groupId: newGroupId,
          name: oldStage.name,
          displayOrder: oldStage.displayOrder ?? null,
        });
        const savedStage = await manager.save(StageEntity, stageEntity);

        for (const oldActivity of oldStage.activities || []) {
          const actEntity = manager.create(ActivityEntity, {
            stageId: savedStage.id,
            name: oldActivity.name,
            currency: oldActivity.currency,
            educationalDescription: oldActivity.educationalDescription,
            storyDescription: oldActivity.storyDescription,
            isVisible: oldActivity.isVisible ?? true,
          });
          await manager.save(ActivityEntity, actEntity);
        }
      }

      this.logger.log(`Created new group ${newGroupId} from template ${templateId}`);

      return savedGroup;
    });
  }

  private async importBadgeTiers(
    manager: EntityManager,
    newGroupId: number,
    templateTiers?: GroupTemplateBadgeTier[]): Promise<{
    byOldId: Map<number, number>;
    byDefaultKey: Map<string, number>;
    fallbackTierId: number | null;
  }> {
    const byOldId = new Map<number, number>();
    const byDefaultKey = new Map<string, number>();
    let fallbackTierId: number | null = null;
    if (Array.isArray(templateTiers) && templateTiers.length > 0) {
      for (const oldTier of templateTiers) {
        const tierEntity = manager.create(BadgeTierEntity, {
          groupId: newGroupId,
          name: oldTier.name,
          color: oldTier.color,
          displayOrder: oldTier.displayOrder,
          defaultKey: oldTier.defaultKey ?? null,
        });
        const savedTier = await manager.save(BadgeTierEntity, tierEntity);
        byOldId.set(oldTier.id, savedTier.id);
        if (savedTier.defaultKey) {
          byDefaultKey.set(savedTier.defaultKey, savedTier.id);
        }
        if (fallbackTierId === null) {
          fallbackTierId = savedTier.id;
        }
      }
      return { byOldId, byDefaultKey, fallbackTierId };
    }
    const seededTiers = this.badgeTiersService
      ? await this.badgeTiersService.seedDefaultTiersForGroup(newGroupId, manager)
      : await this.seedDefaultTiersDirectly(manager, newGroupId);
    for (const tier of seededTiers) {
      if (tier.defaultKey) {
        byDefaultKey.set(tier.defaultKey, tier.id);
      }
      if (fallbackTierId === null) {
        fallbackTierId = tier.id;
      }
    }
    return { byOldId, byDefaultKey, fallbackTierId };
  }

  private async seedDefaultTiersDirectly(manager: EntityManager, groupId: number): Promise<BadgeTierEntity[]> {
    const created: BadgeTierEntity[] = [];
    for (const seed of DEFAULT_BADGE_TIERS) {
      const entity = manager.create(BadgeTierEntity, {
        groupId,
        name: seed.name,
        color: seed.color,
        displayOrder: seed.displayOrder,
        defaultKey: seed.defaultKey,
      });
      created.push(await manager.save(BadgeTierEntity, entity));
    }
    return created;
  }
}
