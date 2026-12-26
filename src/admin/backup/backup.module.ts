import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';

import { SessionModule } from '../../auth/session/session.module';
import { MULTER_FILENAME_CHARSET } from '../../constants/multer-constants';
import { UserRolesModule } from '../../user-roles/user-roles-module';
import { AdminAccessService } from '../admin-access.service';
import { BackupController } from './backup.controller';
import { BackupSchedulerService } from './backup-scheduler.service';
import { BackupService } from './backup.service';

@Module({
  imports: [
    ConfigModule,
    SessionModule,
    UserRolesModule,
    MulterModule.register({
      storage: undefined, // memory storage (default)
      defParamCharset: MULTER_FILENAME_CHARSET,
    }),
  ],
  controllers: [BackupController],
  providers: [AdminAccessService, BackupService, BackupSchedulerService],
  exports: [BackupService],
})
export class BackupModule {}
