import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthAccessModule } from '../auth/access/auth-access.module';
import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { BacklogEntity } from '../database/entities/backlog.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { AccountEntity } from '../database/entities/account.entity';
import { UserEntity } from '../database/entities/user.entity';
import { OrganizationLogModule } from '../organization-log/organization-log.module';
import { BacklogController } from './backlog-controller';
import { BacklogService } from './backlog-service';

@Module({
  imports: [
    TypeOrmModule.forFeature([BacklogEntity, GroupEntity, EnrollmentEntity, AccountEntity, UserEntity]),
    AuthTokenSessionModule,
    AuthAccessModule,
    UserRolesModule,
    OrganizationLogModule,
  ],
  controllers: [BacklogController],
  providers: [BacklogService],
  exports: [BacklogService],
})
export class BacklogModule {}
