import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';

import {
  ADMIN_GROUP_TEMPLATES_ROUTE,
  ADMIN_GROUP_TEMPLATES_SWAGGER_TAG,
} from '../../constants/admin-group-templates-constants';
import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import type {
  AdminGroupTemplateItem,
  AdminGroupTemplateRetentionSettings,
  PaginatedAdminGroupTemplates,
} from './admin-group-template.types';
import { AdminGroupTemplatesRetentionService } from './admin-group-templates-retention.service';
import { AdminGroupTemplatesService } from './admin-group-templates.service';
import { GetAdminGroupTemplatesRetentionQueryDto } from './dto/get-admin-group-templates-retention.query.dto';
import { ListAdminGroupTemplatesQueryDto } from './dto/list-admin-group-templates.query.dto';
import { UpdateAdminGroupTemplateDto } from './dto/update-admin-group-template.dto';
import { UpdateAdminGroupTemplatesRetentionDto } from './dto/update-admin-group-templates-retention.dto';

/**
 * REST controller allowing organization administrators and super administrators
 * to browse, inspect metadata, rename/re-describe, and delete templates in the public gallery.
 */
@ApiTags(ADMIN_GROUP_TEMPLATES_SWAGGER_TAG)
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller(ADMIN_GROUP_TEMPLATES_ROUTE)
export class AdminGroupTemplatesController {
  constructor(
    private readonly service: AdminGroupTemplatesService,
    private readonly retentionService: AdminGroupTemplatesRetentionService,
  ) {}

  /** Returns automatic template gallery deletion settings for the target organization. */
  @Get('retention')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get automatic deletion settings for gallery templates (administrator or super)',
  })
  @ApiOkResponse({ description: 'Current auto-delete enabled flag and retention days' })
  @ApiBadRequestResponse({ description: 'Invalid or missing organizationId for super role' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks role or targets another organization' })
  @ApiNotFoundResponse({ description: 'Organization not found' })
  getRetention(
    @Req() req: Request,
    @Query() query: GetAdminGroupTemplatesRetentionQueryDto,
  ): Promise<AdminGroupTemplateRetentionSettings> {
    return this.retentionService.getRetentionSettings(req, query.organizationId);
  }

  /** Updates automatic template gallery deletion settings for the target organization. */
  @Put('retention')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enable/disable automatic deletion and set retention days for gallery templates (administrator or super)',
  })
  @ApiOkResponse({ description: 'Updated auto-delete settings' })
  @ApiBadRequestResponse({ description: 'Validation error or missing organizationId' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks role or targets another organization' })
  @ApiNotFoundResponse({ description: 'Organization not found' })
  updateRetention(
    @Req() req: Request,
    @Body() dto: UpdateAdminGroupTemplatesRetentionDto,
  ): Promise<AdminGroupTemplateRetentionSettings> {
    return this.retentionService.updateRetentionSettings(req, dto);
  }

  /** Lists public group templates in the gallery (metadata only, without `data`). */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'List public group templates in the gallery (organization administrator or super)',
  })
  @ApiOkResponse({ description: 'Paginated gallery templates metadata including source group info' })
  @ApiBadRequestResponse({ description: 'Invalid pagination or filter query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks administrator/super role or targets another organization' })
  listTemplates(
    @Req() req: Request,
    @Query() query: ListAdminGroupTemplatesQueryDto,
  ): Promise<PaginatedAdminGroupTemplates> {
    return this.service.listTemplates(req, query);
  }

  /** Returns metadata of one public group template (without `data`). */
  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get metadata of a single gallery template without its content snapshot (administrator or super)',
  })
  @ApiOkResponse({ description: 'Template metadata (name, description, source group, creator)' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks permission for this template organization' })
  @ApiNotFoundResponse({ description: 'Template not found in the public gallery' })
  getTemplate(
    @Req() req: Request,
    @Param('id', ParseIntPipe) templateId: number,
  ): Promise<AdminGroupTemplateItem> {
    return this.service.getTemplateById(req, templateId);
  }

  /** Updates only the name and/or description of a public gallery template. */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Edit name and/or description of a gallery template (administrator or super)',
  })
  @ApiOkResponse({ description: 'Updated template metadata (without content snapshot)' })
  @ApiBadRequestResponse({ description: 'Validation error or neither name nor description provided' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks permission for this template organization' })
  @ApiNotFoundResponse({ description: 'Template not found in the public gallery' })
  updateTemplate(
    @Req() req: Request,
    @Param('id', ParseIntPipe) templateId: number,
    @Body() dto: UpdateAdminGroupTemplateDto,
  ): Promise<AdminGroupTemplateItem> {
    return this.service.updateTemplate(req, templateId, dto);
  }

  /** Permanently deletes a public template from the gallery. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a template from the public gallery (administrator or super)',
  })
  @ApiNoContentResponse({ description: 'Template permanently deleted' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid session' })
  @ApiForbiddenResponse({ description: 'Caller lacks permission for this template organization' })
  @ApiNotFoundResponse({ description: 'Template not found in the public gallery' })
  deleteTemplate(
    @Req() req: Request,
    @Param('id', ParseIntPipe) templateId: number,
  ): Promise<void> {
    return this.service.deleteTemplate(req, templateId);
  }
}
