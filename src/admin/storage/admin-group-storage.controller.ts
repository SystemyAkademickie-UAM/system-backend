import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import { AdminGroupStorageService } from './admin-group-storage.service';
import {
  AdminGroupStorageCleanDto,
  AdminGroupStorageDeleteFileDto,
  AdminGroupStorageDetailDto,
  AdminOrganizationGroupStorageDto,
} from './dto/admin-group-storage.dto';

@ApiTags('Admin group storage')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('admin/organizations/:organizationId/groups')
export class AdminGroupStorageController {
  constructor(private readonly groupStorageService: AdminGroupStorageService) {}

  @Get('storage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List attachment storage for every group in the organization' })
  @ApiOkResponse({ type: AdminOrganizationGroupStorageDto })
  @ApiForbiddenResponse({ description: 'Caller is not super or org admin of this organization' })
  @ApiNotFoundResponse({ description: 'Organization not found' })
  listOrganizationGroups(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
  ): Promise<AdminOrganizationGroupStorageDto> {
    return this.groupStorageService.listOrganizationGroups(req, organizationId);
  }

  @Get(':groupId/storage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List attachment files stored for one group' })
  @ApiOkResponse({ type: AdminGroupStorageDetailDto })
  @ApiForbiddenResponse({ description: 'Caller is not super or org admin of this organization' })
  @ApiNotFoundResponse({ description: 'Group is not in this organization' })
  getGroupStorage(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
    @Param('groupId', ParseIntPipe) groupId: number,
  ): Promise<AdminGroupStorageDetailDto> {
    return this.groupStorageService.getGroupStorage(req, organizationId, groupId);
  }

  @Delete(':groupId/storage/files/:attachmentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete one group attachment' })
  @ApiOkResponse({ type: AdminGroupStorageDeleteFileDto })
  @ApiForbiddenResponse({ description: 'Caller is not super or org admin of this organization' })
  @ApiNotFoundResponse({ description: 'Group is not in this organization' })
  deleteGroupFile(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ): Promise<AdminGroupStorageDeleteFileDto> {
    return this.groupStorageService.deleteGroupFile(req, organizationId, groupId, attachmentId);
  }

  @Delete(':groupId/storage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete every attachment stored for one group' })
  @ApiOkResponse({ type: AdminGroupStorageCleanDto })
  @ApiForbiddenResponse({ description: 'Caller is not super or org admin of this organization' })
  @ApiNotFoundResponse({ description: 'Group is not in this organization' })
  cleanGroupStorage(
    @Req() req: Request,
    @Param('organizationId', ParseIntPipe) organizationId: number,
    @Param('groupId', ParseIntPipe) groupId: number,
  ): Promise<AdminGroupStorageCleanDto> {
    return this.groupStorageService.cleanGroupStorage(req, organizationId, groupId);
  }
}
