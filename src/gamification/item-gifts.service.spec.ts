import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { DataSource, Repository } from 'typeorm';

import type { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import type { SessionService, SessionSubject } from '../auth/session/session.service';
import type { BacklogService } from '../backlog/backlog-service';
import type { AccountEntity } from '../database/entities/account.entity';
import type { EarnedItemEntity } from '../database/entities/earned-item.entity';
import type { EnrollmentEntity } from '../database/entities/enrollment.entity';
import type { ItemGiftEntity } from '../database/entities/item-gift.entity';
import type { ItemEntity } from '../database/entities/item.entity';
import type { UserEntity } from '../database/entities/user.entity';
import { ItemGiftsService } from './item-gifts.service';

const mockReq = {} as Request;

const LECTURER_SUBJECT: SessionSubject = {
  userId: 10,
  sessionId: 1,
  organizationId: 2,
  activeRole: 'lecturer',
};

const STUDENT_SUBJECT: SessionSubject = {
  userId: 20,
  sessionId: 2,
  organizationId: 2,
  activeRole: 'student',
};

describe('ItemGiftsService', () => {
  let service: ItemGiftsService;
  let dataSource: { transaction: jest.Mock };
  let manager: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let itemGiftRepo: { create: jest.Mock; save: jest.Mock; find: jest.Mock };
  let itemRepo: { findOne: jest.Mock };
  let enrollmentRepo: { findOne: jest.Mock };
  let accountRepo: { findOne: jest.Mock };
  let userRepo: { findOne: jest.Mock };
  let sessionService: { resolveSubjectFromRequest: jest.Mock };
  let groupAccessPolicy: {
    assertCanManageGroup: jest.Mock;
    studentAccountId: jest.Mock;
  };
  let backlogService: { logEvent: jest.Mock };
  let cacheInvalidator: { invalidateGroup: jest.Mock };

  beforeEach(() => {
    manager = {
      findOne: jest.fn(),
      create: jest.fn((_, data) => data),
      save: jest.fn(async (_, data) => ({ id: 99, ...data })),
    };
    dataSource = {
      transaction: jest.fn(async (fn) => fn(manager)),
    };
    itemGiftRepo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => ({
        id: 55,
        createdAt: new Date('2026-12-29T17:00:00Z'),
        ...data,
      })),
      find: jest.fn().mockResolvedValue([]),
    };
    itemRepo = {
      findOne: jest.fn(),
    };
    enrollmentRepo = {
      findOne: jest.fn(),
    };
    accountRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 200, userId: 20 }),
    };
    userRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 20, name: 'Jan', surname: 'Kowalski', nickname: 'jank' }),
    };
    sessionService = {
      resolveSubjectFromRequest: jest.fn(),
    };
    groupAccessPolicy = {
      assertCanManageGroup: jest.fn().mockResolvedValue(100),
      studentAccountId: jest.fn().mockResolvedValue(200),
    };
    backlogService = {
      logEvent: jest.fn().mockResolvedValue(undefined),
    };
    cacheInvalidator = {
      invalidateGroup: jest.fn(),
    };

    service = new ItemGiftsService(
      dataSource as unknown as DataSource,
      itemGiftRepo as unknown as Repository<ItemGiftEntity>,
      itemRepo as unknown as Repository<ItemEntity>,
      enrollmentRepo as unknown as Repository<EnrollmentEntity>,
      accountRepo as unknown as Repository<AccountEntity>,
      userRepo as unknown as Repository<UserEntity>,
      sessionService as unknown as SessionService,
      groupAccessPolicy as unknown as GroupAccessPolicy,
      backlogService as unknown as BacklogService,
      cacheInvalidator as unknown as never,
    );
  });

  it('rejects unauthenticated sendGift requests', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(null);
    await expect(
      service.sendGift(mockReq, 1, { studentAccountId: 200, itemId: 5 }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('creates gift for enrolled student with optional message and logs ITEM_GIFTED', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(LECTURER_SUBJECT);
    itemRepo.findOne.mockResolvedValue({ id: 5, groupId: 1, name: 'Tarcza', imageRef: 'img-1' });
    enrollmentRepo.findOne.mockResolvedValue({ id: 12, groupId: 1, studentAccountId: 200 });

    const res = await service.sendGift(mockReq, 1, {
      studentAccountId: 200,
      itemId: 5,
      quantity: 2,
      message: 'Świetna robota!',
    });

    expect(groupAccessPolicy.assertCanManageGroup).toHaveBeenCalledWith(LECTURER_SUBJECT, 1);
    expect(itemGiftRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        groupId: 1,
        enrollmentId: 12,
        itemId: 5,
        senderAccountId: 100,
        quantity: 2,
        message: 'Świetna robota!',
        itemNameSnapshot: 'Tarcza',
      }),
    );
    expect(backlogService.logEvent).toHaveBeenCalledWith(
      1,
      200,
      'ITEM_GIFTED',
      expect.objectContaining({ giftId: 55, itemId: 5, quantity: 2 }),
    );
    expect(res.recipientDisplayName).toBe('Jan Kowalski');
    expect(res.claimedAt).toBeNull();
  });

  it('throws NotFoundException when item does not belong to group', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(LECTURER_SUBJECT);
    itemRepo.findOne.mockResolvedValue(null);

    await expect(
      service.sendGift(mockReq, 1, { studentAccountId: 200, itemId: 999 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns empty pending list for non-student sessions', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(LECTURER_SUBJECT);
    groupAccessPolicy.studentAccountId.mockResolvedValue(null);

    const res = await service.listPendingGifts(mockReq, 1);
    expect(res).toEqual({ gifts: [] });
  });

  it('claims pending gift atomically, increments earned_items, and invalidates stats cache', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(STUDENT_SUBJECT);
    manager.findOne
      .mockResolvedValueOnce({ id: 12, groupId: 1, studentAccountId: 200 })
      .mockResolvedValueOnce({
        id: 55,
        groupId: 1,
        enrollmentId: 12,
        itemId: 5,
        quantity: 2,
        itemNameSnapshot: 'Tarcza',
        claimedAt: null,
      })
      .mockResolvedValueOnce({ id: 77, enrollmentId: 12, itemId: 5, quantity: 1 });

    const res = await service.claimGift(mockReq, 1, 55);

    expect(res.quantityAdded).toBe(2);
    expect(res.ownedQuantity).toBe(3);
    expect(cacheInvalidator.invalidateGroup).toHaveBeenCalledWith(1);
    expect(backlogService.logEvent).toHaveBeenCalledWith(
      1,
      200,
      'LECTURER_ITEM_GIFT_CLAIMED',
      expect.objectContaining({ giftId: 55, itemId: 5, quantity: 2 }),
      manager,
    );
  });

  it('rejects double-claiming an already claimed gift', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(STUDENT_SUBJECT);
    manager.findOne
      .mockResolvedValueOnce({ id: 12, groupId: 1, studentAccountId: 200 })
      .mockResolvedValueOnce({
        id: 55,
        groupId: 1,
        enrollmentId: 12,
        itemId: 5,
        quantity: 1,
        itemNameSnapshot: 'Tarcza',
        claimedAt: new Date('2026-12-29T17:10:00Z'),
      });

    await expect(service.claimGift(mockReq, 1, 55)).rejects.toThrow(ConflictException);
  });

  it('forbids claiming gifts when caller is not a student', async () => {
    sessionService.resolveSubjectFromRequest.mockResolvedValue(LECTURER_SUBJECT);
    groupAccessPolicy.studentAccountId.mockResolvedValue(null);

    await expect(service.claimGift(mockReq, 1, 55)).rejects.toThrow(ForbiddenException);
  });
});
