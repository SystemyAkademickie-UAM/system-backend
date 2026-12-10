import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

import { ADMIN_GROUP_TEMPLATES_ORG_ID_MIN } from '../../../constants/admin-group-templates-constants';

function parseOptionalOrgId(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

/** Query parameters for reading per-organization template auto-delete settings. */
export class GetAdminGroupTemplatesRetentionQueryDto {
  @ApiPropertyOptional({
    description: 'Target organization ID (super administrators may specify any active organization; organization administrators use their session organization).',
    minimum: ADMIN_GROUP_TEMPLATES_ORG_ID_MIN,
  })
  @IsOptional()
  @Transform(({ value }) => parseOptionalOrgId(value))
  @IsInt()
  @Min(ADMIN_GROUP_TEMPLATES_ORG_ID_MIN)
  organizationId?: number;
}
