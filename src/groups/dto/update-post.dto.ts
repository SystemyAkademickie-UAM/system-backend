import { Transform } from 'class-transformer';
import { IsBoolean, IsISO8601, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

import { POST_CONTENT_MAX_LENGTH, POST_TITLE_MAX_LENGTH } from '../../constants/post-constants';

export class UpdatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(POST_TITLE_MAX_LENGTH)
  title?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\u0000/g, '') : value))
  @IsOptional()
  @IsString()
  @MaxLength(POST_CONTENT_MAX_LENGTH)
  content?: string;

  /** Toggle post visibility. When set to `true`, `publishedAt` is auto-set by backend. */
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsString()
  auth?: string;

  /** Optional ISO-8601 scheduled publication timestamp or null to unschedule. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  publishAt?: string | null;
}
