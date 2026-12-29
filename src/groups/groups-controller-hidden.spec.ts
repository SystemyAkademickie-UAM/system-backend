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

const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + 7;

describe('GroupsController — hidden group route', () => {
  it('delegates PUT /groups/:groupId/hidden to HiddenGroupsService', async () => {
    const hiddenGroupsService = {
      setGroupHidden: jest.fn().mockResolvedValue({ groupId: PUBLIC_GROUP_ID, isHidden: true }),
    };
    const controller = new GroupsController(
      {} as GroupsService,
      {} as GroupsEnrollmentService,
      {} as BadgesService,
      {} as BadgeTiersService,
      {} as ItemCategoriesService,
      {} as ShopItemsService,
      {} as ShopStudentService,
      {} as RanksService,
      {} as EnrollmentCodesService,
      hiddenGroupsService as unknown as HiddenGroupsService);
    const mockRequest = {} as Request;
    const actual = await controller.setGroupHidden(PUBLIC_GROUP_ID, mockRequest, { hidden: true });
    expect(hiddenGroupsService.setGroupHidden).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, { hidden: true });
    expect(actual).toEqual({ groupId: PUBLIC_GROUP_ID, isHidden: true });
  });
});
