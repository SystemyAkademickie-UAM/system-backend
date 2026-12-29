import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { CreateBadgeDto } from './create-badge.dto';
import { CreateRankDto } from './create-rank.dto';
import { CreateShopItemDto } from './create-shop-item.dto';
import { UpdateRankDto } from './update-rank.dto';
import { UpdateShopItemDto } from './update-shop-item.dto';

function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}

describe('Optional descriptions DTO validation', () => {
  const pipe = createValidationPipe();

  it('accepts CreateBadgeDto without storyDescription and educationalDescription', async () => {
    const result = (await pipe.transform(
      { name: 'Minimal badge', icon: '🏅' },
      { type: 'body', metatype: CreateBadgeDto },
    )) as CreateBadgeDto;
    expect(result.name).toBe('Minimal badge');
    expect(result.storyDescription).toBeUndefined();
    expect(result.educationalDescription).toBeUndefined();
  });

  it('accepts CreateRankDto without descriptions and with optional educationalDescription', async () => {
    const minimal = (await pipe.transform(
      { name: 'Adept', icon: '⭐', requiredPoints: 100 },
      { type: 'body', metatype: CreateRankDto },
    )) as CreateRankDto;
    expect(minimal.name).toBe('Adept');
    expect(minimal.storyDescription).toBeUndefined();
    expect(minimal.educationalDescription).toBeUndefined();

    const withBoth = (await pipe.transform(
      {
        name: 'Mistrz',
        icon: '👑',
        requiredPoints: 500,
        storyDescription: 'Fabularny opis rangi',
        educationalDescription: 'Dydaktyczny opis rangi',
      },
      { type: 'body', metatype: CreateRankDto },
    )) as CreateRankDto;
    expect(withBoth.storyDescription).toBe('Fabularny opis rangi');
    expect(withBoth.educationalDescription).toBe('Dydaktyczny opis rangi');
  });

  it('accepts UpdateRankDto with empty or updated educationalDescription and rejects non-string values', async () => {
    const cleared = (await pipe.transform(
      { educationalDescription: '' },
      { type: 'body', metatype: UpdateRankDto },
    )) as UpdateRankDto;
    expect(cleared.educationalDescription).toBe('');

    await expect(
      pipe.transform(
        { educationalDescription: 123 },
        { type: 'body', metatype: UpdateRankDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts CreateShopItemDto and UpdateShopItemDto without or with empty descriptions', async () => {
    const created = (await pipe.transform(
      { name: 'Bonus', basePrice: 25 },
      { type: 'body', metatype: CreateShopItemDto },
    )) as CreateShopItemDto;
    expect(created.name).toBe('Bonus');
    expect(created.storyDescription).toBeUndefined();
    expect(created.educationalDescription).toBeUndefined();

    const updated = (await pipe.transform(
      { storyDescription: '', educationalDescription: '' },
      { type: 'body', metatype: UpdateShopItemDto },
    )) as UpdateShopItemDto;
    expect(updated.storyDescription).toBe('');
    expect(updated.educationalDescription).toBe('');
  });
});
