import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateItemGiftDto {
  @IsInt()
  @Min(1)
  studentAccountId: number;

  @IsInt()
  @Min(1)
  itemId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  quantity?: number;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) {
      return null;
    }
    const trimmed = String(value).trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  @IsString()
  @MaxLength(500)
  message?: string | null;
}
