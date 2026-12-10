import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  MaxLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

import { STUDENT_PROFILE_BIO_MAX_LENGTH } from '../../constants/student-profile-constants';

const ASCII_CONTROL_MAX = 0x1f;
const ASCII_DEL = 0x7f;
const ASCII_TAB = 0x09;
const ASCII_LF = 0x0a;

/**
 * Normalizes line endings (`\r\n`/`\r` → `\n`), trims outer whitespace, and maps
 * blank strings to `null` while leaving non-string values intact for validator errors.
 */
function normalizeBioInput(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = value.replace(/\r\n?/g, '\n').trim();
  return normalized === '' ? null : normalized;
}

/**
 * Rejects NUL and ASCII control characters except horizontal tab (`\t`) and line feed (`\n`).
 */
@ValidatorConstraint({ name: 'noDisallowedControlChars', async: false })
class NoDisallowedControlCharsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') {
      return false;
    }
    for (let index = 0; index < value.length; index += 1) {
      const code = value.charCodeAt(index);
      const isControl = (code <= ASCII_CONTROL_MAX && code !== ASCII_TAB && code !== ASCII_LF) || code === ASCII_DEL;
      if (isControl) {
        return false;
      }
    }
    return true;
  }

  defaultMessage(): string {
    return 'bio must not contain control characters';
  }
}

/**
 * Payload for creating, updating, or clearing the authenticated student's group profile bio
 * (`PUT` / `PATCH /groups/:groupId/student-profile/bio`).
 */
export class UpsertStudentProfileBioDto {
  @ApiProperty({
    nullable: true,
    type: String,
    maxLength: STUDENT_PROFILE_BIO_MAX_LENGTH,
    example: 'Pasjonat algorytmów i gier RPG.',
    description: 'Student bio text (1–500 chars). Pass `null` or an empty string to clear.',
  })
  @Transform(({ value }: { value: unknown }) => normalizeBioInput(value))
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MaxLength(STUDENT_PROFILE_BIO_MAX_LENGTH)
  @Validate(NoDisallowedControlCharsConstraint)
  bio: string | null;

  @ApiPropertyOptional({ description: 'Optional legacy soft auth token' })
  @IsOptional()
  @IsString()
  auth?: string;
}
