import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsInt, IsOptional, Max, Min } from 'class-validator';

import {
  ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_DEFAULT,
  ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MAX,
  ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MIN,
  ADMIN_GROUP_TEMPLATES_ORG_ID_MIN,
} from '../../../constants/admin-group-templates-constants';

function parseOptionalOrgId(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

/** Request body for updating automatic deletion settings for public gallery templates. */
export class UpdateAdminGroupTemplatesRetentionDto {
  @ApiProperty({
    description: 'Whether automatic deletion of expired public gallery templates is enabled.',
    example: true,
  })
  @IsDefined()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({
    description: 'Number of days after publication before public gallery templates are automatically deleted.',
    example: ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_DEFAULT,
    minimum: ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MIN,
    maximum: ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MAX,
  })
  @IsDefined()
  @Type(() => Number)
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MIN)
  @Max(ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MAX)
  retentionDays: number;

  @ApiPropertyOptional({
    description: 'Target organization ID (super administrators may specify any active organization; organization administrators may only target their session organization).',
    minimum: ADMIN_GROUP_TEMPLATES_ORG_ID_MIN,
  })
  @IsOptional()
  @Transform(({ value }) => parseOptionalOrgId(value))
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATES_ORG_ID_MIN)
  organizationId?: number;
}
