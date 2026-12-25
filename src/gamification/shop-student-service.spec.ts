import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Request } from 'express';

import { ShopStudentService } from './shop-student-service';
import { BacklogEntity } from '../database/entities/backlog.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { EarnedItemEntity } from '../database/entities/earned-item.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { ShopListingEntity } from '../database/entities/shop-listing.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { BacklogService } from '../backlog/backlog-service';
import { mockGroupAccessPolicy } from '../auth/access/group-access-policy.test-utils';
import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService } from '../auth/session/session.service';
import { AccountEntity } from '../database/entities/account.entity';

describe('ShopStudentService', () => {
  let service: ShopStudentService;
  let sessionService: jest.Mocked<SessionService>;
  let groupAccessPolicy: ReturnType<typeof mockGroupAccessPolicy>;
  let backlogService: { logEvent: jest.Mock };
  let manager: Record<string, jest.Mock>;

  const mockRequest = {} as Request;

  beforeEach(async () => {
    manager = {
      findOne: jest.fn(),
      find: jest.fn(),
      save: jest.fn(),
      create: jest.fn(),
      remove: jest.fn(),
    };
    backlogService = { logEvent: jest.fn().mockResolvedValue({}) };

    const mockDataSource = {
      transaction: jest.fn(async (cb) => cb(manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShopStudentService,
        { provide: DataSource, useValue: mockDataSource },
        { provide: getRepositoryToken(GroupEntity), useValue: {} },
        { provide: getRepositoryToken(EnrollmentEntity), useValue: {} },
        { provide: getRepositoryToken(EarnedItemEntity), useValue: {} },
        {
          provide: BacklogService,
          useValue: backlogService,
        },
        {
          provide: SessionService,
          useValue: { resolveSubjectFromRequest: jest.fn() },
        },
        { provide: GroupAccessPolicy, useValue: mockGroupAccessPolicy({
          studentAccountId: jest.fn().mockResolvedValue(100),
        }) },
        { provide: getRepositoryToken(AccountEntity), useValue: { findOne: jest.fn() } },
      ],
    }).compile();

    service = module.get<ShopStudentService>(ShopStudentService);
    sessionService = module.get(SessionService);
    groupAccessPolicy = module.get(GroupAccessPolicy);
  });

  describe('buyItem — extra life', () => {
    beforeEach(() => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({ userId: 1, sessionId: 1, activeRole: null, organizationId: 1 });
      groupAccessPolicy.studentAccountId.mockResolvedValue(100);
    });

    it('should throw BadRequestException when currentLives >= maxLives', async () => {
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === GroupEntity) return { id: 1, shopOpen: true, livesEnabled: true, livesShopEnabled: true, lives: 3, startingLives: 3 };
        if (entity === ItemEntity) return { id: 10, isExtraLife: true, groupId: 1 };
        if (entity === ShopListingEntity) return { id: 20, itemId: 10, basePrice: 50, minPrice: 0 };
        if (entity === EnrollmentEntity) return { id: 5, groupId: 1, studentAccountId: 100 };
        if (entity === StudentStatsEntity) return { id: 50, currency: 100, lives: 3 };
        return null;
      });

      await expect(service.buyItem(mockRequest, 1, 10)).rejects.toThrow(
        'Osiągnięto maksymalną liczbę żyć. Nie można kupić więcej.',
      );
    });

    it('should increment lives by 1 when currentLives < maxLives', async () => {
      const statsObj = { id: 50, currency: 100, lives: 2 };
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === GroupEntity) return { id: 1, shopOpen: true, livesEnabled: true, livesShopEnabled: true, lives: 3, startingLives: 3 };
        if (entity === ItemEntity) return { id: 10, name: 'Dodatkowe Życie', isExtraLife: true, groupId: 1 };
        if (entity === ShopListingEntity) return { id: 20, itemId: 10, basePrice: 50, minPrice: 0 };
        if (entity === EnrollmentEntity) return { id: 5, groupId: 1, studentAccountId: 100 };
        if (entity === StudentStatsEntity) return statsObj;
        return null;
      });
      manager.find.mockResolvedValue([]);
      manager.save.mockResolvedValue({});

      const result = await service.buyItem(mockRequest, 1, 10);

      expect(result).toEqual({ success: true, message: 'Item purchased successfully' });
      expect(statsObj.lives).toBe(3);
      expect(statsObj.currency).toBe(50);
      expect(manager.findOne).toHaveBeenCalledWith(
        ShopListingEntity,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(manager.findOne).toHaveBeenCalledWith(
        StudentStatsEntity,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(manager.findOne).toHaveBeenCalledWith(
        EarnedItemEntity,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
    });

    it('should allow extra life purchase when group lives cap is null', async () => {
      const statsObj = { id: 50, currency: 100, lives: 99 };
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === GroupEntity) return { id: 1, shopOpen: true, livesEnabled: true, livesShopEnabled: true, lives: null, startingLives: 3 };
        if (entity === ItemEntity) return { id: 10, name: 'Dodatkowe Życie', isExtraLife: true, groupId: 1 };
        if (entity === ShopListingEntity) return { id: 20, itemId: 10, basePrice: 50, minPrice: 0 };
        if (entity === EnrollmentEntity) return { id: 5, groupId: 1, studentAccountId: 100 };
        if (entity === StudentStatsEntity) return statsObj;
        return null;
      });
      manager.find.mockResolvedValue([]);
      manager.save.mockResolvedValue({});

      const result = await service.buyItem(mockRequest, 1, 10);

      expect(result).toEqual({ success: true, message: 'Item purchased successfully' });
      expect(statsObj.lives).toBe(100);
    });

    it('rejects purchase when shopOpensAt is in the future', async () => {
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === GroupEntity) {
          return {
            id: 1,
            shopOpen: true,
            shopOpensAt: new Date(Date.now() + 60_000),
          };
        }
        return null;
      });

      await expect(service.buyItem(mockRequest, 1, 10)).rejects.toThrow(
        'Sklep grupy jest obecnie zamknięty.',
      );
    });
  });

  describe('buyItem — perStudentLimit', () => {
    beforeEach(() => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 1,
        sessionId: 1,
        activeRole: null,
        organizationId: 1,
      });
      groupAccessPolicy.studentAccountId.mockResolvedValue(100);
    });

    it('counts lifetime SHOP_PURCHASE rows instead of current inventory quantity', async () => {
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === GroupEntity) return { id: 1, shopOpen: true, shopOpensAt: null };
        if (entity === ItemEntity) return { id: 10, name: 'Hat', isExtraLife: false, groupId: 1 };
        if (entity === ShopListingEntity) {
          return { id: 20, itemId: 10, basePrice: 10, minPrice: 0, perStudentLimit: 1 };
        }
        if (entity === EnrollmentEntity) return { id: 5, groupId: 1, studentAccountId: 100 };
        if (entity === StudentStatsEntity) return { id: 50, currency: 100, totalEarned: 0 };
        if (entity === EarnedItemEntity) return { id: 8, enrollmentId: 5, itemId: 10, quantity: 0 };
        return null;
      });
      manager.find.mockImplementation(async (entity) => {
        if (entity === BacklogEntity) {
          return [{ value: JSON.stringify({ itemId: 10 }) }];
        }
        return [];
      });

      await expect(service.buyItem(mockRequest, 1, 10)).rejects.toThrow(
        'Osiągnięto limit zakupu tego przedmiotu na studenta (1).',
      );
    });
  });

  describe('useItem — backlog payload', () => {
    beforeEach(() => {
      sessionService.resolveSubjectFromRequest.mockResolvedValue({
        userId: 1,
        sessionId: 1,
        activeRole: null,
        organizationId: 1,
      });
      groupAccessPolicy.studentAccountId.mockResolvedValue(100);
    });

    it('should log item details including price alias and descriptions', async () => {
      manager.findOne.mockImplementation(async (entity) => {
        if (entity === EnrollmentEntity) return { id: 5, groupId: 1, studentAccountId: 100 };
        if (entity === EarnedItemEntity) return { id: 8, enrollmentId: 5, itemId: 10, quantity: 1 };
        if (entity === ItemEntity) {
          return {
            id: 10,
            name: 'Mikstura',
            groupId: 1,
            storyDescription: 'Fabula',
            educationalDescription: 'Dydaktyka',
          };
        }
        if (entity === ShopListingEntity) return { id: 20, itemId: 10, basePrice: 50 };
        return null;
      });
      manager.remove.mockResolvedValue({});

      const result = await service.useItem(mockRequest, 1, 10);

      expect(result).toEqual({ success: true, message: 'Item used successfully' });
      expect(manager.findOne).toHaveBeenCalledWith(
        EarnedItemEntity,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
      expect(backlogService.logEvent).toHaveBeenCalledWith(
        1,
        100,
        'ITEM_USED',
        {
          message: 'Użyto przedmiotu: Mikstura.',
          itemId: 10,
          itemName: 'Mikstura',
          basePrice: 50,
          price: null,
          storyDescription: 'Fabula',
          educationalDescription: 'Dydaktyka',
        },
        manager,
      );
    });
  });
});
