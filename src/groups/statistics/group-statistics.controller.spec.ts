import type { Request } from 'express';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../../constants/group-api-constants';
import { GroupStatisticsController } from './group-statistics.controller';
import type { GroupStatisticsService } from './group-statistics.service';

describe('GroupStatisticsController', () => {
  const mockRequest = {} as Request;
  const publicGroupId = GROUP_RESPONSE_GROUP_ID_OFFSET + 4;

  it('delegates to GroupStatisticsService with forceRefresh=false when refresh query param is omitted', async () => {
    const getGroupStatistics = jest.fn().mockResolvedValue({ groupId: publicGroupId });
    const controller = new GroupStatisticsController({
      getGroupStatistics,
    } as unknown as GroupStatisticsService);

    await controller.getGroupStatistics(publicGroupId, mockRequest);

    expect(getGroupStatistics).toHaveBeenCalledWith(mockRequest, publicGroupId, {
      forceRefresh: false,
      includeNames: false,
    });
  });

  it('passes forceRefresh=true when refresh query param is "1" or "true"', async () => {
    const getGroupStatistics = jest.fn().mockResolvedValue({ groupId: publicGroupId });
    const controller = new GroupStatisticsController({
      getGroupStatistics,
    } as unknown as GroupStatisticsService);

    await controller.getGroupStatistics(publicGroupId, mockRequest, '1');
    expect(getGroupStatistics).toHaveBeenLastCalledWith(mockRequest, publicGroupId, {
      forceRefresh: true,
      includeNames: false,
    });

    await controller.getGroupStatistics(publicGroupId, mockRequest, 'true', 'true');
    expect(getGroupStatistics).toHaveBeenLastCalledWith(mockRequest, publicGroupId, {
      forceRefresh: true,
      includeNames: true,
    });
  });
});
