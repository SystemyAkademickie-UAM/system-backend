import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HttpRequestStatsEntity } from '../../database/entities/http-request-stats.entity';
import { UserDailyActivityEntity } from '../../database/entities/user-daily-activity.entity';
import { RequestMetricsService } from './request-metrics.service';

/**
 * Provides the request-timing collector.
 */
@Module({
  imports: [TypeOrmModule.forFeature([HttpRequestStatsEntity, UserDailyActivityEntity])],
  providers: [RequestMetricsService],
  exports: [RequestMetricsService],
})
export class RequestMetricsModule {}
