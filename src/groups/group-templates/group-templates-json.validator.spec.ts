import { BadRequestException, ValidationPipe } from '@nestjs/common';

import { POST_CONTENT_MAX_LENGTH } from '../../constants/post-constants';
import {
  ImportGroupTemplateEntryDto,
  ImportGroupTemplatesDto,
} from '../dto/group-templates-json.dto';
import {
  buildUniqueTemplateName,
  GROUP_TEMPLATE_JSON_FORMAT,
  GROUP_TEMPLATE_JSON_FORMAT_VERSION,
  MAX_TEMPLATE_ITEMS_PER_SECTION,
  validateAndSanitizeTemplateData,
} from './group-templates-json.validator';

/** Template description cap on `ImportGroupTemplateEntryDto`. Distinct from post content. */
const TEMPLATE_DESCRIPTION_MAX_LENGTH = 2000;

function makeValidTemplateData() {
  return {
    group: {
      name: 'Grupa Algorytmy',
      subjectName: 'Algorytmy i Struktury Danych',
      imageRef: 'banner-uuid-1',
      description: 'Opis testowy',
      currency: 'Marchewki',
      currencyEmoji: '🥕',
      lives: 3,
      startingLives: 3,
      livesIcon: '❤️',
    },
    badgeTiers: [
      {
        id: 1,
        groupId: 10,
        name: 'Zwykła',
        color: '#859584',
        displayOrder: 0,
        defaultKey: 'common',
      },
    ],
    badges: [
      {
        id: 2,
        groupId: 10,
        name: 'Pierwszy krok',
        educationalDescription: 'Rozwiązanie pierwszego zadania',
        icon: 'star',
        storyDescription: null,
        rewardAmount: 25,
        rarity: 'common',
        tierId: 1,
        globalDiscountType: null,
        globalDiscountValue: 0,
        isSecret: false,
      },
    ],
    ranks: [
      {
        id: 3,
        groupId: 10,
        name: 'Nowicjusz',
        requiredPoints: 0,
        icon: 'shield',
        storyDescription: null,
        educationalDescription: 'Podstawowy poziom opanowania materiału',
        uniqueStoreItems: ['Przywilej'],
        globalDiscountType: null,
        globalDiscountValue: 0,
      },
    ],
    itemCategories: [
      {
        id: 4,
        groupId: 10,
        name: 'Bonusy',
        description: null,
        displayOrder: 1,
        color: '#1ecc38',
      },
    ],
    items: [
      {
        id: 5,
        groupId: 10,
        categoryId: 4,
        imageRef: null,
        name: 'Dodatkowe 15 minut',
        storyDescription: null,
        educationalDescription: 'Na kolokwium',
        listing: {
          basePrice: 50,
          minPrice: 20,
          stockQuantity: 10,
          perStudentLimit: 1,
          rankPromotions: [{ rankId: 3, promotionType: 'percent', value: 10 }],
          badgePromotions: [{ badgeId: 2, promotionType: 'fixed', value: 5 }],
        },
      },
    ],
    posts: [{ title: 'Start', content: 'Witamy' }],
    stages: [
      {
        id: 6,
        groupId: 10,
        name: 'Etap 1',
        displayOrder: 1,
        activities: [
          {
            name: 'Zadanie 1',
            currency: 20,
            educationalDescription: 'Edukacyjny opis',
            storyDescription: 'Fabularny opis',
            isVisible: true,
          },
        ],
      },
    ],
  };
}

describe('group-templates-json.validator', () => {
  it('validates and preserves full GroupTemplateData while stripping unknown fields', () => {
    const raw = {
      ...makeValidTemplateData(),
      unknownTopField: 'should-be-stripped',
      group: {
        ...makeValidTemplateData().group,
        extraSecret: 'stripped',
      },
    };

    const sanitized = validateAndSanitizeTemplateData(raw, 0);

    expect(sanitized.group.name).toBe('Grupa Algorytmy');
    expect((sanitized as unknown as Record<string, unknown>).unknownTopField).toBeUndefined();
    expect((sanitized.group as unknown as Record<string, unknown>).extraSecret).toBeUndefined();
    expect(sanitized.badgeTiers).toHaveLength(1);
    expect(sanitized.badges[0].tierId).toBe(1);
    expect(sanitized.ranks[0].educationalDescription).toBe('Podstawowy poziom opanowania materiału');
    expect(sanitized.items[0].listing?.rankPromotions).toEqual([
      { rankId: 3, promotionType: 'percent', value: 10 },
    ]);
  });

  it('accepts legacy templates without badgeTiers, tierId, or isSecret', () => {
    const data = makeValidTemplateData();
    const legacy = {
      group: data.group,
      badges: [
        {
          id: 2,
          groupId: 10,
          name: 'Legacy badge',
          educationalDescription: null,
          icon: null,
          storyDescription: null,
          rewardAmount: 10,
          rarity: 'common',
          globalDiscountType: null,
          globalDiscountValue: null,
        },
      ],
      ranks: [],
      itemCategories: [],
      items: [],
      posts: [],
      stages: [],
    };

    const sanitized = validateAndSanitizeTemplateData(legacy, 0);
    expect(sanitized.badgeTiers).toBeUndefined();
    expect(sanitized.badges[0].name).toBe('Legacy badge');
  });

  it('rejects missing group.name, malformed nested objects, and oversized arrays', () => {
    expect(() => validateAndSanitizeTemplateData({ group: { name: '   ' } }, 0)).toThrow(
      BadRequestException,
    );

    const invalidBadge = makeValidTemplateData();
    invalidBadge.badges = [{ id: 'not-int' } as unknown as (typeof invalidBadge.badges)[number]];
    expect(() => validateAndSanitizeTemplateData(invalidBadge, 0)).toThrow(BadRequestException);

    const oversized = makeValidTemplateData();
    oversized.posts = Array.from({ length: MAX_TEMPLATE_ITEMS_PER_SECTION + 1 }, () => ({
      title: 'T',
      content: 'C',
    }));
    expect(() => validateAndSanitizeTemplateData(oversized, 0)).toThrow(BadRequestException);
  });

  it('accepts post content of 5000 characters and rejects 5001', () => {
    const accepted = makeValidTemplateData();
    accepted.posts = [{ title: 'T', content: 'a'.repeat(POST_CONTENT_MAX_LENGTH) }];
    const sanitized = validateAndSanitizeTemplateData(accepted, 0);
    expect(sanitized.posts[0].content).toHaveLength(POST_CONTENT_MAX_LENGTH);

    const rejected = makeValidTemplateData();
    rejected.posts = [{ title: 'T', content: 'a'.repeat(POST_CONTENT_MAX_LENGTH + 1) }];
    expect(() => validateAndSanitizeTemplateData(rejected, 0)).toThrow(
      new BadRequestException(
        `templates[0].data.posts[0].content exceeds maximum length of ${POST_CONTENT_MAX_LENGTH}`,
      ),
    );
  });

  it('keeps the template description limit at 2000 characters', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metatype = { type: 'body' as const, metatype: ImportGroupTemplateEntryDto };

    const accepted = (await pipe.transform(
      {
        name: 'Szablon',
        description: 'd'.repeat(TEMPLATE_DESCRIPTION_MAX_LENGTH),
        data: {},
      },
      metatype,
    )) as ImportGroupTemplateEntryDto;
    expect(accepted.description).toHaveLength(TEMPLATE_DESCRIPTION_MAX_LENGTH);

    await expect(
      pipe.transform(
        {
          name: 'Szablon',
          description: 'd'.repeat(TEMPLATE_DESCRIPTION_MAX_LENGTH + 1),
          data: {},
        },
        metatype,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('generates collision-free unique names on repeated imports', () => {
    const existing = new Set<string>(['algorytmy', 'algorytmy (import)']);
    expect(buildUniqueTemplateName('Algorytmy', existing)).toBe('Algorytmy (import 2)');
    expect(buildUniqueTemplateName('Algorytmy', existing)).toBe('Algorytmy (import 3)');
    expect(buildUniqueTemplateName('Nowy', existing)).toBe('Nowy');
  });

  it('passes NestJS global ValidationPipe with whitelist + forbidNonWhitelisted', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    const transformed = (await pipe.transform(
      {
        format: GROUP_TEMPLATE_JSON_FORMAT,
        formatVersion: GROUP_TEMPLATE_JSON_FORMAT_VERSION,
        visibilityMode: 'private',
        duplicateStrategy: 'rename',
        templates: [
          {
            name: '  Szablon A  ',
            description: null,
            isPublic: true,
            data: makeValidTemplateData(),
          },
        ],
      },
      { type: 'body', metatype: ImportGroupTemplatesDto },
    )) as ImportGroupTemplatesDto;

    expect(transformed.templates[0].name).toBe('Szablon A');
    expect((transformed.templates[0].data.group as { name: string }).name).toBe('Grupa Algorytmy');
  });
});
