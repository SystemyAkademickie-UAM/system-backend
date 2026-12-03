import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

import {
  ADMIN_GROUP_TEMPLATE_DESCRIPTION_MAX_LENGTH,
  ADMIN_GROUP_TEMPLATE_NAME_MAX_LENGTH,
  ADMIN_GROUP_TEMPLATE_NAME_MIN_LENGTH,
} from '../../../constants/admin-group-templates-constants';

function trimStringIfString(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.trim();
}

function normalizeDescriptionInput(value: unknown): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Request body for updating a gallery template's metadata.
 * Only `name` and `description` are editable; template content (`data`) cannot be modified here.
 */
export class UpdateAdminGroupTemplateDto {
  @ApiPropertyOptional({
    description: 'Updated template display name (non-empty after trimming).',
    minLength: ADMIN_GROUP_TEMPLATE_NAME_MIN_LENGTH,
    maxLength: ADMIN_GROUP_TEMPLATE_NAME_MAX_LENGTH,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(({ value }) => trimStringIfString(value))
  @IsString()
  @MinLength(ADMIN_GROUP_TEMPLATE_NAME_MIN_LENGTH)
  @MaxLength(ADMIN_GROUP_TEMPLATE_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    description: 'Updated template description. Send `null` or an empty string to clear the description.',
    nullable: true,
    maxLength: ADMIN_GROUP_TEMPLATE_DESCRIPTION_MAX_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }) => normalizeDescriptionInput(value))
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(ADMIN_GROUP_TEMPLATE_DESCRIPTION_MAX_LENGTH)
  description?: string | null;
}
