import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import {
  ADMIN_GROUP_TEMPLATE_SEARCH_MAX_LENGTH,
  ADMIN_GROUP_TEMPLATES_LIMIT_DEFAULT,
  ADMIN_GROUP_TEMPLATES_LIMIT_MAX,
  ADMIN_GROUP_TEMPLATES_LIMIT_MIN,
  ADMIN_GROUP_TEMPLATES_OFFSET_MIN,
  ADMIN_GROUP_TEMPLATES_ORG_ID_MIN,
} from '../../../constants/admin-group-templates-constants';

function parseOptionalQueryNumber(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

function trimOptionalQueryString(value: unknown): unknown {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Query parameters for listing group templates in the admin gallery. */
export class ListAdminGroupTemplatesQueryDto {
  @ApiPropertyOptional({
    description: 'Maximum number of templates returned in one page.',
    default: ADMIN_GROUP_TEMPLATES_LIMIT_DEFAULT,
    minimum: ADMIN_GROUP_TEMPLATES_LIMIT_MIN,
    maximum: ADMIN_GROUP_TEMPLATES_LIMIT_MAX,
  })
  @IsOptional()
  @Transform(({ value }) => parseOptionalQueryNumber(value))
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATES_LIMIT_MIN)
  @Max(ADMIN_GROUP_TEMPLATES_LIMIT_MAX)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Number of templates to skip for pagination.',
    default: ADMIN_GROUP_TEMPLATES_OFFSET_MIN,
    minimum: ADMIN_GROUP_TEMPLATES_OFFSET_MIN,
  })
  @IsOptional()
  @Transform(({ value }) => parseOptionalQueryNumber(value))
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATES_OFFSET_MIN)
  offset?: number;

  @ApiPropertyOptional({
    description: 'Optional case-insensitive filter matched against template name, description, or source group name.',
    maxLength: ADMIN_GROUP_TEMPLATE_SEARCH_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }) => trimOptionalQueryString(value))
  @IsString()
  @MaxLength(ADMIN_GROUP_TEMPLATE_SEARCH_MAX_LENGTH)
  search?: string;

  @ApiPropertyOptional({
    description: 'Optional organization filter (super administrators may inspect any organization; organization administrators are limited to their session organization).',
    minimum: ADMIN_GROUP_TEMPLATES_ORG_ID_MIN,
  })
  @IsOptional()
  @Transform(({ value }) => parseOptionalQueryNumber(value))
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATES_ORG_ID_MIN)
  organizationId?: number;
}
