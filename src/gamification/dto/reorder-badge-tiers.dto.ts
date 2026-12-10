import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  BADGE_TIER_DISPLAY_ORDER_MAX,
  BADGE_TIER_DISPLAY_ORDER_MIN,
  BADGE_TIERS_MAX_PER_GROUP,
} from '../../constants/badge-tiers-constants';

/**
 * Single tier ordering entry inside `ReorderBadgeTiersDto`.
 */
export class BadgeTierOrderItemDto {
  @ApiProperty({ example: 1, minimum: 1 })
  @IsInt()
  @Min(1)
  id: number;

  @ApiProperty({
    example: 0,
    minimum: BADGE_TIER_DISPLAY_ORDER_MIN,
    maximum: BADGE_TIER_DISPLAY_ORDER_MAX,
  })
  @IsInt()
  @Min(BADGE_TIER_DISPLAY_ORDER_MIN)
  @Max(BADGE_TIER_DISPLAY_ORDER_MAX)
  displayOrder: number;
}

/**
 * Payload submitted when batch reordering badge tiers in a course group.
 */
export class ReorderBadgeTiersDto {
  @ApiProperty({ type: [BadgeTierOrderItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(BADGE_TIERS_MAX_PER_GROUP)
  @ValidateNested({ each: true })
  @Type(() => BadgeTierOrderItemDto)
  items: BadgeTierOrderItemDto[];

  @ApiPropertyOptional({ description: 'Optional legacy soft auth token' })
  @IsOptional()
  @IsString()
  auth?: string;
}
