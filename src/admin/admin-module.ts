import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthAccessModule } from '../auth/access/auth-access.module';
import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { LoginModule } from '../auth/login/login-module';
import { SessionModule } from '../auth/session/session.module';
import { AccountEntity } from '../database/entities/account.entity';
import { DriveEntity } from '../database/entities/drive.entity';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';
import { GroupEntity } from '../database/entities/group.entity';
import { GroupTemplateEntity } from '../database/entities/group-template.entity';
import { IdpCertificateEntity } from '../database/entities/idp-certificate.entity';
import { OrganizationEntity } from '../database/entities/organization.entity';
import { OrganizationLogEntity } from '../database/entities/organization-log.entity';
import { PostEntity } from '../database/entities/post.entity';
import { UserEntity } from '../database/entities/user.entity';
import { DriveModule } from '../drive/drive-module';
import { GroupAttachmentsModule } from '../group-attachments/group-attachments-module';
import { UserRolesModule } from '../user-roles/user-roles-module';
import { AdminAccessService } from './admin-access.service';
import { AccountRemovalService } from './accounts/account-removal.service';
import { AdminOrganizationAccountRosterService } from './accounts/admin-organization-account-roster.service';
import { AdminManageableOrganizationsController } from './accounts/admin-manageable-organizations.controller';
import { AdminOrganizationAccountsController } from './accounts/admin-organization-accounts.controller';
import { AdminOrganizationAccountsService } from './accounts/admin-organization-accounts.service';
import { OrganizationLogModule } from '../organization-log/organization-log.module';
import { SuperAdminBootstrapModule } from './bootstrap/super-admin-bootstrap.module';
import { AdminOrganizationAdministratorsController } from './organizations/admin-organization-administrators.controller';
import { AdminOrganizationAdministratorsService } from './organizations/admin-organization-administrators.service';
import { AdminOrganizationsController } from './organizations/admin-organizations.controller';
import { AdminOrganizationsService } from './organizations/admin-organizations.service';
import { AdminOrganizationStorageController } from './storage/admin-organization-storage.controller';
import { AdminOrganizationStorageService } from './storage/admin-organization-storage.service';
import { AdminGroupStorageController } from './storage/admin-group-storage.controller';
import { AdminGroupStorageService } from './storage/admin-group-storage.service';
import { AdminGroupTemplatesAccessService } from './group-templates/admin-group-templates-access.service';
import { AdminGroupTemplatesController } from './group-templates/admin-group-templates.controller';
import { AdminGroupTemplatesRetentionService } from './group-templates/admin-group-templates-retention.service';
import { AdminGroupTemplatesSchedulerService } from './group-templates/admin-group-templates-scheduler.service';
import { AdminGroupTemplatesService } from './group-templates/admin-group-templates.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OrganizationEntity,
      IdpCertificateEntity,
      AccountEntity,
      UserEntity,
      GroupEntity,
      GroupTemplateEntity,
      DriveEntity,
      GroupAttachmentEntity,
      OrganizationLogEntity,
      PostEntity,
    ]),
    DriveModule,
    GroupAttachmentsModule,
    AuthAccessModule,
    AuthTokenSessionModule,
    LoginModule,
    SessionModule,
    UserRolesModule,
    SuperAdminBootstrapModule,
    OrganizationLogModule,
  ],
  controllers: [
    AdminOrganizationsController,
    AdminOrganizationAdministratorsController,
    AdminManageableOrganizationsController,
    AdminOrganizationAccountsController,
    AdminOrganizationStorageController,
    AdminGroupStorageController,
    AdminGroupTemplatesController,
  ],
  providers: [
    AdminAccessService,
    AdminOrganizationsService,
    AdminOrganizationAdministratorsService,
    AdminOrganizationAccountsService,
    AdminOrganizationAccountRosterService,
    AccountRemovalService,
    AdminOrganizationStorageService,
    AdminGroupStorageService,
    AdminGroupTemplatesAccessService,
    AdminGroupTemplatesService,
    AdminGroupTemplatesRetentionService,
    AdminGroupTemplatesSchedulerService,
  ],
})
export class AdminModule {}
