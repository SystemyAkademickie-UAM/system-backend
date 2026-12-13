import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH } from '../../constants/database-entity-constants';
import {
  JOIN_TOKEN_MIN_MAX_USES,
  JOIN_TOKEN_TTL_MAX_MINUTES,
  JOIN_TOKEN_TTL_MIN_MINUTES,
} from '../../constants/join-token-constants';

/**
 * Teacher body for `POST /api/groups/:groupId/join-tokens`.
 * `ttlMinutes` omitted → 24 hours in the service. Explicit `null` → never expires.
 * `@IsOptional` skips the numeric checks for both omitted and `null`.
 */
export class CreateJoinTokenDto {
  @IsOptional()
  @IsInt()
  @Min(JOIN_TOKEN_TTL_MIN_MINUTES)
  @Max(JOIN_TOKEN_TTL_MAX_MINUTES)
  ttlMinutes?: number | null;

  @IsOptional()
  @IsInt()
  @Min(JOIN_TOKEN_MIN_MAX_USES)
  maxUses?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH)
  label?: string;
}
