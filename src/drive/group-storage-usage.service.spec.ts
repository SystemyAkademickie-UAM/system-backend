import {
  GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
  GROUP_ATTACHMENT_MAX_FILE_BYTES,
} from '../constants/group-attachment-constants';
import {
  STORAGE_USAGE_PERCENT_TENTHS_DIVISOR,
  STORAGE_USAGE_PERCENT_TENTHS_SCALE,
} from '../constants/organization-storage-constants';
import { GroupStorageUsageService } from './group-storage-usage.service';

const GROUP_ID = 12;
const ATTACHMENT_BYTES = 2048;
const DRIVE_BYTES = 4096;

describe('GroupStorageUsageService', () => {
  it('sums attachment and drive bytes for the group quota', async () => {
    const service = new GroupStorageUsageService(
      queryRepository(ATTACHMENT_BYTES) as never,
      queryRepository(DRIVE_BYTES) as never,
    );

    await expect(service.getUsage(GROUP_ID)).resolves.toEqual({
      usedBytes: ATTACHMENT_BYTES + DRIVE_BYTES,
      quotaBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES,
      availableBytes: GROUP_ATTACHMENT_GROUP_QUOTA_BYTES - ATTACHMENT_BYTES - DRIVE_BYTES,
      usagePercent: Math.round(
        ((ATTACHMENT_BYTES + DRIVE_BYTES) / GROUP_ATTACHMENT_GROUP_QUOTA_BYTES)
          * STORAGE_USAGE_PERCENT_TENTHS_SCALE,
      ) / STORAGE_USAGE_PERCENT_TENTHS_DIVISOR,
      maxFileBytes: GROUP_ATTACHMENT_MAX_FILE_BYTES,
    });
  });
});

function queryRepository(total: number): { createQueryBuilder: () => unknown } {
  return {
    createQueryBuilder: () => {
      const builder = {
        select: () => builder,
        where: () => builder,
        getRawOne: async () => ({ total }),
      };
      return builder;
    },
  };
}
