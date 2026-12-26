import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthAccessModule } from '../auth/access/auth-access.module';
import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { AccountEntity } from '../database/entities/account.entity';
import { DriveEntity } from '../database/entities/drive.entity';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { OrganizationEntity } from '../database/entities/organization.entity';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { OrganizationLogModule } from '../organization-log/organization-log.module';
import { DriveController } from './drive-controller';
import { DriveService } from './drive-service';
import { GroupStorageUsageService } from './group-storage-usage.service';
import { ImageOptimizerService } from './image-optimizer.service';
import { OrganizationStorageUsageService } from './organization-storage-usage.service';
import { StorageUsageController } from './storage-usage.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DriveEntity,
      OrganizationEntity,
      AccountEntity,
      GroupEntity,
      GroupAttachmentEntity,
    ]),
    AuthTokenSessionModule,
    AuthAccessModule,
    UserRolesModule,
    OrganizationLogModule,
  ],
  controllers: [DriveController, StorageUsageController],
  providers: [DriveService, ImageOptimizerService, OrganizationStorageUsageService, GroupStorageUsageService],
  exports: [DriveService, OrganizationStorageUsageService, GroupStorageUsageService],
})
export class DriveModule {}
