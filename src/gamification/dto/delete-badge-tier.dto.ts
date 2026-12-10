import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min, ValidateIf } from 'class-validator';

/**
 * Optional request body for `DELETE /groups/:groupId/badge-tiers/:tierId`.
 */
export class DeleteBadgeTierDto {
  @ApiPropertyOptional({
    example: 2,
    minimum: 1,
    description: 'Target tier id in the same group to reassign existing badges before deleting the tier',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  replacementTierId?: number;

  @ApiPropertyOptional({ description: 'Optional legacy soft auth token' })
  @IsOptional()
  @IsString()
  auth?: string;
}
