import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule, seconds } from '@nestjs/throttler';

import {
  AUTH_THROTTLE_DEFAULT_LIMIT,
  AUTH_THROTTLE_TTL_SECONDS,
} from './constants/throttler-constants';
import { SamlModule } from './auth/saml/saml.module';
import { CounterModule } from './counter/counter-module';
import { DatabaseModule } from './database/database-module';
import { LoginModule } from './auth/login/login-module';
import { DriveModule } from './drive/drive-module';
import { GroupAttachmentsModule } from './group-attachments/group-attachments-module';
import { GamificationModule } from './gamification/gamification-module';
import { StudentProfileModule } from './student-profile/student-profile-module';
import { GroupsModule } from './groups/groups-module';
import { StagesModule } from './stages/stages-module';
import { ActivitiesModule } from './activities/activities-module';
import { StudentManagementModule } from './student-management/student-management-module';
import { ProfileModule } from './profile/profile-module';
import { AdminModule } from './admin/admin-module';
import { ProductionLogsModule } from './ops/logs/production-logs.module';
import { RequestMetricsModule } from './ops/metrics/request-metrics.module';
import { StatisticsModule } from './admin/statistics/statistics.module';
import { BackupModule } from './admin/backup/backup.module';
import { BacklogModule } from './backlog/backlog-module';
import { BannersModule } from './banners/banners-module';
import { BroadcastsModule } from './broadcasts/broadcasts-module';
import { DocumentsModule } from './documents/documents-module';
import { MaintenanceModeModule } from './maintenance/maintenance-mode.module';
import { PatchNotesModule } from './patch-notes/patch-notes-module';
import { FaqModule } from './faq/faq-module';
import { OrganizationLogModule } from './organization-log/organization-log.module';
import { GroupStatisticsCacheModule } from './groups/statistics/group-statistics-cache.module';
import { RankingModule } from './ranking/ranking.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      { ttl: seconds(AUTH_THROTTLE_TTL_SECONDS), limit: AUTH_THROTTLE_DEFAULT_LIMIT },
    ]),
    DatabaseModule,
    SamlModule,
    LoginModule,
    AdminModule,
    ProductionLogsModule,
    RequestMetricsModule,
    BackupModule,
    CounterModule,
    GamificationModule,
    GroupStatisticsCacheModule,
    RankingModule,
    GroupsModule,
    StagesModule,
    ActivitiesModule,
    DriveModule,
    GroupAttachmentsModule,
    StudentProfileModule,
    StudentManagementModule,
    ProfileModule,
    BacklogModule,
    BannersModule,
    BroadcastsModule,
    MaintenanceModeModule,
    DocumentsModule,
    PatchNotesModule,
    FaqModule,
    OrganizationLogModule,
    StatisticsModule,
  ],
})
export class AppModule {}
