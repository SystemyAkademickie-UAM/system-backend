import { Module } from '@nestjs/common';

import { AuthAccessModule } from '../auth/access/auth-access.module';
import { AuthTokenSessionModule } from '../auth/api-token/auth-token-session-module';
import { GroupAuthorizationService } from './group-authorization.service';

@Module({
  imports: [AuthTokenSessionModule, AuthAccessModule],
  providers: [GroupAuthorizationService],
  exports: [GroupAuthorizationService, AuthAccessModule],
})
export class GroupAuthorizationModule {}
