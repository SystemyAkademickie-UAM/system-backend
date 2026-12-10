import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { BadgeEntity } from '../../database/entities/badge.entity';
import { BadgeTierEntity } from '../../database/entities/badge-tier.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import { GroupTemplatesExportService } from './group-templates-export-service';

describe('GroupTemplatesExportService — badgeTiers snapshot', () => {
  let service: GroupTemplatesExportService;
  let mockManager: {
    findOne: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    query: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  beforeEach(async () => {
    mockManager = {
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((_entity: unknown, payload: Record<string, unknown>) => ({ id: 99, ...payload })),
      save: jest.fn(async (_entity: unknown, value: unknown) => value),
      query: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupTemplatesExportService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: jest.fn(async (cb: (manager: typeof mockManager) => Promise<unknown>) => cb(mockManager)),
          },
        },
      ],
    }).compile();
    service = module.get<GroupTemplatesExportService>(GroupTemplatesExportService);
  });

  it('throws NotFoundException when the source group does not exist', async () => {
    mockManager.findOne.mockResolvedValue(null);
    await expect(service.exportGroupToTemplate(77, 1, 'Tpl', undefined, false)).rejects.toThrow(NotFoundException);
  });

  it('includes ordered badgeTiers and badge tierId in the saved template snapshot', async () => {
    const group = Object.assign(new GroupEntity(), {
      id: 7,
      name: 'Algorytmy',
      subjectName: 'CS',
      imageRef: null,
      description: null,
      currency: 'XP',
      currencyEmoji: '⭐',
      lives: 3,
      startingLives: 3,
      livesIcon: null,
    });
    const tier = Object.assign(new BadgeTierEntity(), {
      id: 21,
      groupId: 7,
      name: 'Lśniąca',
      color: '#ffd700',
      displayOrder: 0,
      defaultKey: null,
    });
    const badge = Object.assign(new BadgeEntity(), {
      id: 31,
      groupId: 7,
      name: 'Gwiazda',
      educationalDescription: 'Opis',
      icon: '⭐',
      storyDescription: null,
      rewardAmount: 10,
      rarity: 'common',
      tierId: 21,
      globalDiscountType: null,
      globalDiscountValue: 0,
      isSecret: false,
    });
    mockManager.findOne.mockResolvedValue(group);
    mockManager.find.mockImplementation(async (entityClass: unknown) => {
      if (entityClass === BadgeTierEntity) {
        return [tier];
      }
      if (entityClass === BadgeEntity) {
        return [badge];
      }
      return [];
    });
    const actual = await service.exportGroupToTemplate(7, 5, 'Szablon', 'Opis', true);
    expect(mockManager.save).toHaveBeenCalledWith(
      GroupTemplateEntity,
      expect.objectContaining({
        data: expect.objectContaining({
          badgeTiers: [
            { id: 21, groupId: 7, name: 'Lśniąca', color: '#ffd700', displayOrder: 0, defaultKey: null },
          ],
          badges: [expect.objectContaining({ id: 31, tierId: 21 })],
        }),
      }));
    expect(actual.id).toBe(99);
  });
});
