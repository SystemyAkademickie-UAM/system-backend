import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { STUDENT_PROFILE_BIO_MAX_LENGTH } from '../../constants/student-profile-constants';
import { DeleteStudentProfileBioDto } from './delete-student-profile-bio.dto';
import { UpsertStudentProfileBioDto } from './upsert-student-profile-bio.dto';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

async function transformAndValidate<T>(metatype: new () => T, payload: unknown): Promise<T> {
  return validationPipe.transform(payload, { type: 'body', metatype }) as Promise<T>;
}

describe('Student profile bio DTO validation', () => {
  describe('UpsertStudentProfileBioDto', () => {
    it('trims outer whitespace and normalizes CRLF line endings while preserving multiline Unicode text', async () => {
      const actual = await transformAndValidate(UpsertStudentProfileBioDto, {
        bio: '  Lubię algorytmy 🦉\r\nDruga linia\tOK  ',
      });
      expect(actual.bio).toBe('Lubię algorytmy 🦉\nDruga linia\tOK');
    });

    it('accepts an exact max-length bio and rejects one character over the limit', async () => {
      const maxBio = 'a'.repeat(STUDENT_PROFILE_BIO_MAX_LENGTH);
      const actual = await transformAndValidate(UpsertStudentProfileBioDto, { bio: maxBio });
      expect(actual.bio).toHaveLength(STUDENT_PROFILE_BIO_MAX_LENGTH);
      await expect(transformAndValidate(UpsertStudentProfileBioDto, {
        bio: 'a'.repeat(STUDENT_PROFILE_BIO_MAX_LENGTH + 1),
      })).rejects.toThrow(BadRequestException);
    });

    it('maps empty and whitespace-only strings as well as explicit null to null', async () => {
      expect((await transformAndValidate(UpsertStudentProfileBioDto, { bio: '' })).bio).toBeNull();
      expect((await transformAndValidate(UpsertStudentProfileBioDto, { bio: '   \r\n\t  ' })).bio).toBeNull();
      expect((await transformAndValidate(UpsertStudentProfileBioDto, { bio: null })).bio).toBeNull();
    });

    it('rejects missing bio property so empty payloads cannot clear an existing bio by mistake', async () => {
      await expect(transformAndValidate(UpsertStudentProfileBioDto, {})).rejects.toThrow(BadRequestException);
    });

    it.each([123, true, {}, ['hello']])('rejects non-string bio value %p', async (invalidBio) => {
      await expect(transformAndValidate(UpsertStudentProfileBioDto, { bio: invalidBio })).rejects.toThrow(
        BadRequestException);
    });

    it.each(['abc\x00def', 'bell\x07', 'esc\x1b[31m', 'del\x7f'])('rejects control characters in %p', async (badBio) => {
      await expect(transformAndValidate(UpsertStudentProfileBioDto, { bio: badBio })).rejects.toThrow(
        BadRequestException);
    });

    it('rejects unexpected extra fields such as studentAccountId', async () => {
      await expect(transformAndValidate(UpsertStudentProfileBioDto, {
        bio: 'OK',
        studentAccountId: 99,
      })).rejects.toThrow(BadRequestException);
    });
  });

  describe('DeleteStudentProfileBioDto', () => {
    it('accepts empty payload or optional auth and rejects unexpected fields', async () => {
      expect((await transformAndValidate(DeleteStudentProfileBioDto, {})).auth).toBeUndefined();
      expect((await transformAndValidate(DeleteStudentProfileBioDto, { auth: 'tok' })).auth).toBe('tok');
      await expect(transformAndValidate(DeleteStudentProfileBioDto, { studentAccountId: 99 })).rejects.toThrow(
        BadRequestException);
    });
  });
});
