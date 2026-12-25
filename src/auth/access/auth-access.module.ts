import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AccountEntity } from '../../database/entities/account.entity';
import { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { UserRolesModule } from '../../user-roles/user-roles-module';
import { GroupAccessPolicy } from './group-access-policy.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([GroupEntity, AccountEntity, EnrollmentEntity]),
    UserRolesModule,
  ],
  providers: [GroupAccessPolicy],
  exports: [GroupAccessPolicy],
})
export class AuthAccessModule {}
