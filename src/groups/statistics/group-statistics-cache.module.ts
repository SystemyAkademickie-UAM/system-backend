import { Global, Module } from '@nestjs/common';

import { GroupStatisticsCacheService } from './group-statistics-cache.service';

@Global()
@Module({
  providers: [GroupStatisticsCacheService],
  exports: [GroupStatisticsCacheService],
})
export class GroupStatisticsCacheModule {}
