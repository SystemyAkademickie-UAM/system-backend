import { Transform } from 'class-transformer';
import { IsISO8601, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { POST_CONTENT_MAX_LENGTH, POST_TITLE_MAX_LENGTH } from '../../constants/post-constants';

export class CreatePostDto {
  /** Optional when using `maq_auth` cookie (browser clients). */
  @IsOptional()
  @IsString()
  auth?: string;

  @Transform(({ value }) => (value === undefined || value === null ? '' : String(value).trim()))
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_TITLE_MAX_LENGTH)
  title: string;

  @Transform(({ value }) =>
    value === undefined || value === null
      ? ''
      : String(value).replace(/\u0000/g, '').trim(),
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_CONTENT_MAX_LENGTH)
  content: string;

  /** ISO-8601 creation date sent from the frontend (e.g. `"2026-06-15T20:00:00.000Z"`). */
  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  /** Optional ISO-8601 scheduled publication timestamp. */
  @IsOptional()
  @IsISO8601()
  publishAt?: string;
}
