import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDefined, IsOptional, IsString } from 'class-validator';

/**
 * Request body for `PUT /api/groups/:groupId/hidden`.
 */
export class SetGroupHiddenDto {
  @ApiProperty({ example: true, description: 'Whether the group should be hidden for the caller' })
  @IsDefined()
  @IsBoolean()
  hidden: boolean;

  @ApiPropertyOptional({ description: 'Optional legacy soft auth token' })
  @IsOptional()
  @IsString()
  auth?: string;
}
