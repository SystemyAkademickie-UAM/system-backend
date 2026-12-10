import { IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min, ValidateIf } from 'class-validator';
import { SHOP_PROMOTION_PERCENT_MAX } from '../../constants/shop-promotion-constants';
import { BadgeRarity, PromotionType } from '../../database/entities/badge.entity';

/**
 * DTO for creating a badge within a course group.
 * Frontend sends camelCase; service maps to snake_case columns.
 */
export class CreateBadgeDto {
  /** Optional when using `maq_auth` cookie (browser clients). */
  @IsOptional()
  @IsString()
  auth?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  icon: string;

  @IsOptional()
  @IsString()
  educationalDescription?: string;

  @IsOptional()
  @IsString()
  storyDescription?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  rewardAmount?: number;

  @IsOptional()
  @IsEnum(BadgeRarity)
  rarity?: BadgeRarity;

  /** Target per-group badge tier id (`gamification.badge_tiers.id`). */
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  tierId?: number;

  /** Secret badge: details hidden from students until earned (default `false`). */
  @IsOptional()
  @IsBoolean()
  isSecret?: boolean;

  /** Visibility toggle. When `true`, `publishedAt` is auto-set and students are notified (default `false`). */
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsIn([PromotionType.PERCENT, PromotionType.FIXED])
  globalDiscountType?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @ValidateIf((dto: CreateBadgeDto) => dto.globalDiscountType === PromotionType.PERCENT)
  @Max(SHOP_PROMOTION_PERCENT_MAX)
  globalDiscountValue?: number;
}
