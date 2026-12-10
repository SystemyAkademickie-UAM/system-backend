import { ApiPropertyOptional } from '@nestjs/swagger';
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
 * Payload for updating a badge tier (`PATCH /groups/:groupId/badge-tiers/:tierId`).
 * Rejects `null` on all editable fields so non-nullable columns cannot be cleared.
 */
export class UpdateBadgeTierDto {
  @ApiPropertyOptional({ example: 'Pospolita', maxLength: GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ example: '#38bdf8', description: '6-digit HEX color (#RRGGBB)' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString()
  @Matches(BADGE_TIER_HEX_COLOR_PATTERN, { message: 'color must be a 6-digit hex color like #00eeff' })
  color?: string;

  @ApiPropertyOptional({
    example: 1,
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
