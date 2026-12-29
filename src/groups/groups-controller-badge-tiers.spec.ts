import { BadRequestException } from '@nestjs/common';
import type { Request } from 'express';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import type { BadgesService } from '../gamification/badges-service';
import type { BadgeTiersService } from '../gamification/badge-tiers-service';
import type { ItemCategoriesService } from '../gamification/item-categories-service';
import type { RanksService } from '../gamification/ranks-service';
import type { ShopItemsService } from '../gamification/shop-items-service';
import type { ShopStudentService } from '../gamification/shop-student-service';
import type { EnrollmentCodesService } from './enrollment-codes-service';
import { GroupsController } from './groups-controller';
import type { GroupsEnrollmentService } from './groups-enrollment-service';
import type { GroupsService } from './groups-service';
import type { HiddenGroupsService } from './hidden-groups.service';

const INTERNAL_GROUP_ID = 7;
const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + INTERNAL_GROUP_ID;

describe('GroupsController — badge tiers routes', () => {
  let controller: GroupsController;
  let badgeTiersService: {
    getTiersForGroup: jest.Mock;
    createTier: jest.Mock;
    reorderTiers: jest.Mock;
    updateTier: jest.Mock;
    deleteTier: jest.Mock;
  };
  const mockRequest = {} as Request;

  beforeEach(() => {
    badgeTiersService = {
      getTiersForGroup: jest.fn().mockResolvedValue([]),
      createTier: jest.fn().mockResolvedValue({ id: 5 }),
      reorderTiers: jest.fn().mockResolvedValue([]),
      updateTier: jest.fn().mockResolvedValue({ id: 5 }),
      deleteTier: jest.fn().mockResolvedValue({ deleted: true, id: 5, reassignedBadgesCount: 0 }),
    };
    controller = new GroupsController(
      {} as GroupsService,
      {} as GroupsEnrollmentService,
      {} as BadgesService,
      badgeTiersService as unknown as BadgeTiersService,
      {} as ItemCategoriesService,
      {} as ShopItemsService,
      {} as ShopStudentService,
      {} as RanksService,
      {} as EnrollmentCodesService,
      {} as HiddenGroupsService);
  });

  it('converts public groupId to internal groupId across GET, POST, PATCH reorder, and PATCH update', async () => {
    await controller.getBadgeTiers(PUBLIC_GROUP_ID, mockRequest);
    expect(badgeTiersService.getTiersForGroup).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID);
    await controller.createBadgeTier(PUBLIC_GROUP_ID, mockRequest, { name: 'Lśniąca', color: '#ffd700' });
    expect(badgeTiersService.createTier).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID, {
      name: 'Lśniąca',
      color: '#ffd700',
    });
    await controller.reorderBadgeTiers(PUBLIC_GROUP_ID, mockRequest, { items: [{ id: 1, displayOrder: 0 }] });
    expect(badgeTiersService.reorderTiers).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID, {
      items: [{ id: 1, displayOrder: 0 }],
    });
    await controller.updateBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, { color: '#38bdf8' });
    expect(badgeTiersService.updateTier).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID, 5, { color: '#38bdf8' });
  });

  it('parses replacementTierId from query or body on DELETE and rejects invalid or mismatched values', async () => {
    await controller.deleteBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, '2', undefined);
    expect(badgeTiersService.deleteTier).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID, 5, {
      replacementTierId: 2,
      auth: undefined,
    });
    await controller.deleteBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, undefined, { replacementTierId: 3, auth: 'tok' });
    expect(badgeTiersService.deleteTier).toHaveBeenCalledWith(mockRequest, INTERNAL_GROUP_ID, 5, {
      replacementTierId: 3,
      auth: 'tok',
    });
    expect(() => controller.deleteBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, 'abc', undefined)).toThrow(
      BadRequestException);
    expect(() => controller.deleteBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, '0', undefined)).toThrow(
      BadRequestException);
    expect(() => controller.deleteBadgeTier(PUBLIC_GROUP_ID, 5, mockRequest, '2', { replacementTierId: 3 })).toThrow(
      BadRequestException);
  });
});
