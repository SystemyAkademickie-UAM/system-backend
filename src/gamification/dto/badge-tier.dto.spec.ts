import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { CreateBadgeDto } from './create-badge.dto';
import { CreateBadgeTierDto } from './create-badge-tier.dto';
import { DeleteBadgeTierDto } from './delete-badge-tier.dto';
import { ReorderBadgeTiersDto } from './reorder-badge-tiers.dto';
import { UpdateBadgeDto } from './update-badge.dto';
import { UpdateBadgeTierDto } from './update-badge-tier.dto';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

async function transformAndValidate<T>(metatype: new () => T, payload: unknown): Promise<T> {
  return validationPipe.transform(payload, { type: 'body', metatype }) as Promise<T>;
}

describe('Badge tier DTO validation', () => {
  describe('CreateBadgeTierDto', () => {
    it('trims name and normalizes 6-digit hex color to lowercase', async () => {
      const actual = await transformAndValidate(CreateBadgeTierDto, {
        name: '  Lśniąca  ',
        color: '  #FFD700  ',
        displayOrder: 4,
      });
      expect(actual.name).toBe('Lśniąca');
      expect(actual.color).toBe('#ffd700');
      expect(actual.displayOrder).toBe(4);
    });

    it('rejects blank whitespace-only name', async () => {
      await expect(transformAndValidate(CreateBadgeTierDto, {
        name: '   ',
        color: '#00eeff',
      })).rejects.toThrow(BadRequestException);
    });

    it.each([
      'red',
      '#fff',
      '00eeff',
      '#gggggg',
      '#00eeff; background: url(https://evil.example)',
      '',
    ])('rejects invalid or unsafe color value %s', async (invalidColor) => {
      await expect(transformAndValidate(CreateBadgeTierDto, {
        name: 'Zwykła',
        color: invalidColor,
      })).rejects.toThrow(BadRequestException);
    });

    it('rejects null displayOrder and unknown properties', async () => {
      await expect(transformAndValidate(CreateBadgeTierDto, {
        name: 'Lśniąca',
        color: '#ffd700',
        displayOrder: null,
      })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(CreateBadgeTierDto, {
        name: 'Lśniąca',
        color: '#ffd700',
        extraField: true,
      })).rejects.toThrow(BadRequestException);
    });
  });

  describe('UpdateBadgeTierDto', () => {
    it('accepts partial updates with normalized color', async () => {
      const actual = await transformAndValidate(UpdateBadgeTierDto, { color: '#38BDF8' });
      expect(actual.color).toBe('#38bdf8');
      expect(actual.name).toBeUndefined();
    });

    it('rejects explicit null values on name, color, and displayOrder', async () => {
      await expect(transformAndValidate(UpdateBadgeTierDto, { name: null })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(UpdateBadgeTierDto, { color: null })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(UpdateBadgeTierDto, { displayOrder: null })).rejects.toThrow(BadRequestException);
    });
  });

  describe('ReorderBadgeTiersDto', () => {
    it('accepts valid reorder items and rejects empty or negative values', async () => {
      const actual = await transformAndValidate(ReorderBadgeTiersDto, {
        items: [
          { id: 3, displayOrder: 0 },
          { id: 1, displayOrder: 1 },
        ],
      });
      expect(actual.items).toHaveLength(2);
      await expect(transformAndValidate(ReorderBadgeTiersDto, { items: [] })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(ReorderBadgeTiersDto, {
        items: [{ id: 0, displayOrder: 0 }],
      })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(ReorderBadgeTiersDto, {
        items: [{ id: 1, displayOrder: -1 }],
      })).rejects.toThrow(BadRequestException);
    });
  });

  describe('DeleteBadgeTierDto', () => {
    it('accepts empty payload or positive replacementTierId and rejects invalid values', async () => {
      const actualEmpty = await transformAndValidate(DeleteBadgeTierDto, {});
      expect(actualEmpty.replacementTierId).toBeUndefined();
      const actualWithTarget = await transformAndValidate(DeleteBadgeTierDto, { replacementTierId: 2 });
      expect(actualWithTarget.replacementTierId).toBe(2);
      await expect(transformAndValidate(DeleteBadgeTierDto, { replacementTierId: 0 })).rejects.toThrow(
        BadRequestException);
      await expect(transformAndValidate(DeleteBadgeTierDto, { replacementTierId: null })).rejects.toThrow(
        BadRequestException);
    });
  });

  describe('CreateBadgeDto and UpdateBadgeDto tierId validation', () => {
    it('accepts positive integer tierId and rejects null or zero', async () => {
      const actualCreate = await transformAndValidate(CreateBadgeDto, {
        name: 'Mistrz',
        icon: '🏅',
        tierId: 5,
      });
      expect(actualCreate.tierId).toBe(5);
      const actualUpdate = await transformAndValidate(UpdateBadgeDto, { tierId: 6 });
      expect(actualUpdate.tierId).toBe(6);
      await expect(transformAndValidate(CreateBadgeDto, {
        name: 'Mistrz',
        icon: '🏅',
        tierId: 0,
      })).rejects.toThrow(BadRequestException);
      await expect(transformAndValidate(UpdateBadgeDto, { tierId: null })).rejects.toThrow(BadRequestException);
    });
  });
});
