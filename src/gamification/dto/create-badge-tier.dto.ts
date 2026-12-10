import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import {
  BADGE_TIER_DISPLAY_ORDER_MAX,
  BADGE_TIER_DISPLAY_ORDER_MIN,
  BADGE_TIER_HEX_COLOR_PATTERN,
} from '../../constants/badge-tiers-constants';
import { GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH } from '../../constants/database-entity-constants';

/**
 * Payload for creating a custom badge tier in a course group (`POST /groups/:groupId/badge-tiers`).
 */
export class CreateBadgeTierDto {
  @ApiProperty({ example: 'Lśniąca', maxLength: GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH)
  name: string;

  @ApiProperty({ example: '#ffd700', description: '6-digit HEX color (#RRGGBB)' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @Matches(BADGE_TIER_HEX_COLOR_PATTERN, { message: 'color must be a 6-digit hex color like #00eeff' })
  color: string;

  @ApiPropertyOptional({
    example: 4,
    minimum: BADGE_TIER_DISPLAY_ORDER_MIN,
    maximum: BADGE_TIER_DISPLAY_ORDER_MAX,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(BADGE_TIER_DISPLAY_ORDER_MIN)
  @Max(BADGE_TIER_DISPLAY_ORDER_MAX)
  displayOrder?: number;

  @ApiPropertyOptional({ description: 'Optional legacy soft auth token' })
  @IsOptional()
  @IsString()
  auth?: string;
}
