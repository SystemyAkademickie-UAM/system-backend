import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { BacklogModule } from '../backlog/backlog-module';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { RankEntity } from '../database/entities/rank.entity';
import { RankingRaceResultEntity } from '../database/entities/ranking-race-result.entity';
import { RankingRaceRewardItemEntity } from '../database/entities/ranking-race-reward-item.entity';
import { RankingRaceRewardEntity } from '../database/entities/ranking-race-reward.entity';
import { RankingRaceEntity } from '../database/entities/ranking-race.entity';
import { GroupAuthorizationModule } from '../groups/group-authorization.module';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { RankingController } from './ranking.controller';
import { RankingEvaluationService } from './ranking-evaluation.service';
import { RankingSchedulerService } from './ranking-scheduler.service';
import { RankingService } from './ranking.service';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      RankingRaceEntity,
      RankingRaceRewardEntity,
      RankingRaceRewardItemEntity,
      RankingRaceResultEntity,
      GroupEntity,
      EnrollmentEntity,
      RankEntity,
      ItemEntity,
    ]),
    AuthTokenSessionModule,
    UserRolesModule,
    GroupAuthorizationModule,
    BacklogModule,
  ],
  controllers: [RankingController],
  providers: [RankingEvaluationService, RankingSchedulerService, RankingService],
  exports: [RankingEvaluationService],
})
export class RankingModule {}
