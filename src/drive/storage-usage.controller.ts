import { Controller, Get, HttpCode, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { MAQ_SESSION_COOKIE_NAME } from '../constants/session-constants';
import { DriveService, StorageUsageResponse } from './drive-service';

/**
 * Organization storage usage for the signed-in lecturer or administrator.
 * Kept off `/api/drive/:driveRef` so `usage` is not parsed as an object id.
 */
@ApiTags('Drive')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('storage')
export class StorageUsageController {
  constructor(private readonly driveService: DriveService) {}

  @Get('usage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Storage quota and usage for the session organization, or one group when groupId is set',
  })
  @ApiQuery({ name: 'groupId', required: false, description: 'Public group id' })
  @ApiOkResponse({ description: 'Quota, bytes used, and entry-image limits' })
  getUsage(@Req() req: Request, @Query('groupId') groupId?: string): Promise<StorageUsageResponse> {
    return this.driveService.getStorageUsage(req, groupId);
  }
}
