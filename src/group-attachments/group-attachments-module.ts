import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthAccessModule } from '../auth/access/auth-access.module';
import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { GroupAttachmentEntity } from '../database/entities/group-attachment.entity';
import { DriveModule } from '../drive/drive-module';
import { OrganizationLogModule } from '../organization-log/organization-log.module';
import { GroupAttachmentsController } from './group-attachments-controller';
import { GroupAttachmentsService } from './group-attachments-service';

@Module({
  imports: [
    TypeOrmModule.forFeature([GroupAttachmentEntity]),
    DriveModule,
    AuthAccessModule,
    AuthTokenSessionModule,
    OrganizationLogModule,
  ],
  controllers: [GroupAttachmentsController],
  providers: [GroupAttachmentsService],
  exports: [GroupAttachmentsService],
})
export class GroupAttachmentsModule {}
