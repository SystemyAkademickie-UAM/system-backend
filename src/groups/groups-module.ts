import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { EnrollmentCodeEntity } from '../database/entities/enrollment-code.entity';
import { GroupJoinTokenEntity } from '../database/entities/group-join-token.entity';
import { AccountEntity } from '../database/entities/account.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { HiddenGroupEntity } from '../database/entities/hidden-group.entity';
import { GroupTemplateEntity } from '../database/entities/group-template.entity';
import { GroupTemplateFavoriteEntity } from '../database/entities/group-template-favorite.entity';
import { PostEntity } from '../database/entities/post.entity';
import { StudentStatsEntity } from '../database/entities/student-stats.entity';
import { UserEntity } from '../database/entities/user.entity';
import { GamificationModule } from '../gamification/gamification-module';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { GroupAuthorizationModule } from './group-authorization.module';
import { GroupsEnrollmentService } from './groups-enrollment-service';
import { EnrollmentCodesService } from './enrollment-codes-service';
import { OrganizationLogModule } from '../organization-log/organization-log.module';
import { BacklogModule } from '../backlog/backlog-module';
import { GroupsController } from './groups-controller';
import { GroupsService } from './groups-service';
import { HiddenGroupsService } from './hidden-groups.service';
import { GroupsPostsController } from './groups-posts-controller';
import { GroupsPostsService } from './groups-posts-service';
import { GroupsCurrencyController } from './groups-currency-controller';
import { GroupsCurrencyService } from './groups-currency-service';
import { GroupTemplatesController } from './group-templates/group-templates-controller';
import { GroupTemplatesCrudController } from './group-templates/group-templates-crud-controller';
import { GroupTemplatesCrudService } from './group-templates/group-templates-crud-service';
import { GroupTemplatesExportService } from './group-templates/group-templates-export-service';
import { GroupTemplatesImportService } from './group-templates/group-templates-import-service';
import { ShopSchedulerService } from './shop-scheduler-service';
import { GroupStatisticsController } from './statistics/group-statistics.controller';
import { GroupStatisticsService } from './statistics/group-statistics.service';
import { JoinByTokenController, GroupJoinTokensController } from './join-tokens/join-tokens.controller';
import { JoinTokensService } from './join-tokens/join-tokens.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      GroupEntity,
      HiddenGroupEntity,
      AccountEntity,
      EnrollmentEntity,
      EnrollmentCodeEntity,
      GroupJoinTokenEntity,
      PostEntity,
      StudentStatsEntity,
      GroupTemplateEntity,
      GroupTemplateFavoriteEntity,
      UserEntity,
    ]),
    AuthTokenSessionModule,
    UserRolesModule,
    GroupAuthorizationModule,
    GamificationModule,
    BacklogModule,
    OrganizationLogModule,
  ],
  controllers: [
    GroupsController,
    GroupsPostsController,
    GroupsCurrencyController,
    GroupTemplatesController,
    GroupTemplatesCrudController,
    GroupStatisticsController,
    GroupJoinTokensController,
    JoinByTokenController,
  ],
  providers: [
    GroupsService,
    HiddenGroupsService,
    GroupsEnrollmentService,
    EnrollmentCodesService,
    GroupsPostsService,
    GroupsCurrencyService,
    GroupTemplatesExportService,
    GroupTemplatesImportService,
    GroupTemplatesCrudService,
    ShopSchedulerService,
    GroupStatisticsService,
    JoinTokensService,
  ],
  exports: [GroupStatisticsService],
})
export class GroupsModule {}
