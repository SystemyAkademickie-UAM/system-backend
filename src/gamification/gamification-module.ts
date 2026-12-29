import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { AccountEntity } from '../database/entities/account.entity';
import { BadgeEntity } from '../database/entities/badge.entity';
import { BadgeTierEntity } from '../database/entities/badge-tier.entity';
import { EarnedBadgeEntity } from '../database/entities/earned-badge.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ItemCategoryEntity } from '../database/entities/item-category.entity';
import { ItemCategoryLinkEntity } from '../database/entities/item-category-link.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { ShopListingEntity } from '../database/entities/shop-listing.entity';
import { DefaultItemTemplateEntity } from '../database/entities/default-item-template.entity';
import { EarnedItemEntity } from '../database/entities/earned-item.entity';
import { ItemGiftEntity } from '../database/entities/item-gift.entity';
import { UserEntity } from '../database/entities/user.entity';
import { ShopListingBadgePromotionEntity } from '../database/entities/shop-listing-badge-promotion.entity';
import { ShopListingRankPromotionEntity } from '../database/entities/shop-listing-rank-promotion.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { GroupAuthorizationModule } from '../groups/group-authorization.module';
import { BadgesService } from './badges-service';
import { BadgeTiersService } from './badge-tiers-service';
import { ItemCategoriesService } from './item-categories-service';
import { RanksService } from './ranks-service';
import { ShopItemsService } from './shop-items-service';
import { ShopTemplatesService } from './shop-templates-service';
import { ShopStudentService } from './shop-student-service';
import { BacklogModule } from '../backlog/backlog-module';

import { IconsController } from './icons-controller';
import { ItemGiftsController } from './item-gifts.controller';
import { ItemGiftsService } from './item-gifts.service';
import { ShopTemplatesController } from './shop-templates-controller';

/**
 * Gamification domain module – badges, ranks, and shop item categories.
 * Exports services so they can be injected in `GroupsModule`.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      BadgeEntity,
      BadgeTierEntity,
      EarnedBadgeEntity,
      RankEntity,
      GroupEntity,
      ItemCategoryEntity,
      ItemEntity,
      ItemCategoryEntity,
      ItemCategoryLinkEntity,
      ShopListingEntity,
      DefaultItemTemplateEntity,
      EnrollmentEntity,
      EarnedItemEntity,
      ItemGiftEntity,
      UserEntity,
      ShopListingBadgePromotionEntity,
      ShopListingRankPromotionEntity,
      StudentStatsEntity,
      AccountEntity,
    ]),
    AuthTokenSessionModule,
    UserRolesModule,
    GroupAuthorizationModule,
    BacklogModule,
  ],
  controllers: [IconsController, ShopTemplatesController, ItemGiftsController],
  providers: [BadgesService, BadgeTiersService, RanksService, ItemCategoriesService, ShopItemsService, ShopTemplatesService, ShopStudentService, ItemGiftsService],
  exports: [BadgesService, BadgeTiersService, RanksService, ItemCategoriesService, ShopItemsService, ShopTemplatesService, ShopStudentService, ItemGiftsService],
})
export class GamificationModule {}
