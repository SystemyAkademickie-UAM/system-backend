import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SessionModule } from '../../auth/session/session.module';
import { HttpRequestStatsEntity } from '../../database/entities/http-request-stats.entity';
import { UserDailyActivityEntity } from '../../database/entities/user-daily-activity.entity';
import { RequestMetricsModule } from '../../ops/metrics/request-metrics.module';
import { LogStoreService } from '../../ops/logs/log-store.service';
import { UserRolesModule } from '../../user-roles/user-roles-module';
import { AdminAccessService } from '../admin-access.service';
import { BackupModule } from '../backup/backup.module';
import { StatisticsActivityService } from './statistics-activity.service';
import { StatisticsController } from './statistics.controller';
import { StatisticsOrganizationsService } from './statistics-organizations.service';
import { StatisticsOverviewService } from './statistics-overview.service';
import { StatisticsPerformanceService } from './statistics-performance.service';
import { StatisticsRequirementsService } from './statistics-requirements.service';
import { StatisticsSystemService } from './statistics-system.service';
import { StatisticsTeachersService } from './statistics-teachers.service';

/**
 * Supervising-person statistics API.
 */
@Module({
  imports: [
    SessionModule,
    UserRolesModule,
    RequestMetricsModule,
    BackupModule,
    TypeOrmModule.forFeature([HttpRequestStatsEntity, UserDailyActivityEntity]),
  ],
  controllers: [StatisticsController],
  providers: [
    AdminAccessService,
    StatisticsRequirementsService,
    StatisticsOverviewService,
    StatisticsActivityService,
    StatisticsPerformanceService,
    StatisticsTeachersService,
    StatisticsOrganizationsService,
    StatisticsSystemService,
    LogStoreService,
  ],
})
export class StatisticsModule {}
