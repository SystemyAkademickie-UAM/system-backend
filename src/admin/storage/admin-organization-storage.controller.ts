import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import { AdminOrganizationStorageService } from './admin-organization-storage.service';
import {
  DeleteOrganizationStorageFileResponseDto,
  OrganizationDashboardDetailDto,
  OrganizationStorageDetailDto,
} from './dto/admin-organization-storage.dto';

@ApiTags('Admin organizations')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('admin/organizations/:organizationId')
export class AdminOrganizationStorageController {
  constructor(
    private readonly storageService: AdminOrganizationStorageService,
  ) {}

  @Get('dashboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Get organization overview and dashboard metrics (super or organization administrator)',
  })
  @ApiOkResponse({
    description: 'Organization profile, account stats, group stats, and storage usage',
    type: OrganizationDashboardDetailDto,
  })
  @ApiForbiddenResponse({
    description: 'Caller lacks permission for this organization',
  })
  @ApiNotFoundResponse({ description: 'Organization not found' })
  getDashboard(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
  ): Promise<OrganizationDashboardDetailDto> {
    return this.storageService.getOrganizationDashboard(req, organizationId);
  }

  @Get('storage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Get organization storage utilization, folder path, and stored banners/files (super or organization administrator)',
  })
  @ApiOkResponse({
    description: 'Storage quota, used bytes, assigned folder path, and file inventory',
    type: OrganizationStorageDetailDto,
  })
  @ApiForbiddenResponse({
    description: 'Caller lacks permission for this organization',
  })
  @ApiNotFoundResponse({ description: 'Organization not found' })
  getStorage(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
  ): Promise<OrganizationStorageDetailDto> {
    return this.storageService.getOrganizationStorage(req, organizationId);
  }

  @Delete('storage/files/:ref')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete one stored file and release its quota (super or organization administrator)',
  })
  @ApiQuery({
    name: 'force',
    required: false,
    description: 'Pass true to delete a file that is still a group banner',
  })
  @ApiOkResponse({
    description: 'File removed, or already absent. Includes usage after the delete.',
    type: DeleteOrganizationStorageFileResponseDto,
  })
  @ApiConflictResponse({
    description: 'File is a group banner. Retry with force=true. Body code is file_in_use.',
  })
  @ApiForbiddenResponse({ description: 'Caller lacks permission for this organization' })
  @ApiNotFoundResponse({ description: 'Organization not found, or the file belongs to another organization' })
  deleteFile(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
    @Param('ref', new ParseUUIDPipe({ version: '4' })) ref: string,
    @Query('force') force?: string,
  ): Promise<DeleteOrganizationStorageFileResponseDto> {
    return this.storageService.deleteOrganizationFile(req, organizationId, ref, force === 'true');
  }
}
