import { BadRequestException, Body, Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Req, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { toInternalGroupId } from '../constants/group-api-constants';
import { InventoryHistoryItemDto } from '../gamification/dto/inventory-history.dto';

import { CreateBadgeDto } from '../gamification/dto/create-badge.dto';
import { CreateBadgeTierDto } from '../gamification/dto/create-badge-tier.dto';
import { CreateItemCategoryDto } from '../gamification/dto/create-item-category.dto';
import { CreateShopItemDto } from '../gamification/dto/create-shop-item.dto';
import { CreateShopItemFromTemplateDto } from '../gamification/dto/create-shop-item-from-template.dto';
import { DeleteBadgeTierDto } from '../gamification/dto/delete-badge-tier.dto';
import { ReorderBadgeTiersDto } from '../gamification/dto/reorder-badge-tiers.dto';
import { UpdateBadgeDto } from '../gamification/dto/update-badge.dto';
import { UpdateBadgeTierDto } from '../gamification/dto/update-badge-tier.dto';
import { UpdateItemCategoryDto } from '../gamification/dto/update-item-category.dto';
import { UpdateShopItemDto } from '../gamification/dto/update-shop-item.dto';
import { CreateRankDto } from '../gamification/dto/create-rank.dto';
import { UpdateRankDto } from '../gamification/dto/update-rank.dto';
import { BadgeTierEntity } from '../database/entities/badge-tier.entity';
import { BadgesService } from '../gamification/badges-service';
import {
  type BadgeTierListItem,
  BadgeTiersService,
  type DeleteBadgeTierResponse,
} from '../gamification/badge-tiers-service';
import { ItemCategoriesService } from '../gamification/item-categories-service';
import { ShopItemsService } from '../gamification/shop-items-service';
import { ShopStudentService } from '../gamification/shop-student-service';
import { RanksService } from '../gamification/ranks-service';
import { CreateEnrollmentCodeDto } from './dto/create-enrollment-code.dto';
import { CreateGroupBodyDto } from './dto/create-group-body.dto';
import { GenerateCodeBodyDto } from './dto/generate-code-body.dto';
import { JoinGroupQueryDto } from './dto/join-group-query.dto';
import { SetGroupHiddenDto } from './dto/set-group-hidden.dto';
import { UpdateEnrollmentCodeDto } from './dto/update-enrollment-code.dto';
import { UpdateGroupMembersDto } from './dto/manage-group-members.dto';
import { UpdateGroupBodyDto } from './dto/update-group-body.dto';
import { UpdateLivesConfigDto } from './dto/update-lives-config.dto';
import { UpdateShopStatusDto } from './dto/update-shop-status.dto';
import { EnrollmentCodesService } from './enrollment-codes-service';
import { EnrollGroupResponseBody, GroupsEnrollmentService } from './groups-enrollment-service';
import { CreateGroupResponseBody, GenerateCodeResponseBody, GetGroupsCatalogResponseBody, GetUserGroupsResponseBody, GroupPreviewResponseBody, GroupsService, LivesConfigResponseBody, UpdateGroupResponseBody } from './groups-service';
import { HiddenGroupsService, type SetGroupHiddenResponseBody } from './hidden-groups.service';

/**
 * Course group creation API for lecturers.
 */
@ApiTags('Groups')
@Controller('groups')
export class GroupsController {
  constructor(
    private readonly groupsService: GroupsService,
    private readonly groupsEnrollmentService: GroupsEnrollmentService,
    private readonly badgesService: BadgesService,
    private readonly badgeTiersService: BadgeTiersService,
    private readonly itemCategoriesService: ItemCategoriesService,
    private readonly shopItemsService: ShopItemsService,
    private readonly shopStudentService: ShopStudentService,
    private readonly ranksService: RanksService,
    private readonly enrollmentCodesService: EnrollmentCodesService,
    private readonly hiddenGroupsService: HiddenGroupsService) {}

  /**
   * Returns groups for the authenticated user (student enrollments and lecturer-owned groups).
   * Auth: `maq_auth` cookie or optional `auth` query param. Requires `X-Browser-ID` for strong binding.
   */
  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get groups for the authenticated user (student enrollments and lecturer-owned groups)' })
  getUserGroups(@Req() req: Request): Promise<GetUserGroupsResponseBody> {
    return this.groupsService.getUserGroups(req);
  }

  /**
   * Returns all groups split into `myGroups` and `otherGroups` for the authenticated user.
   * GET /groups/catalog
   */
  @Get('catalog')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get groups catalog split into my groups and other groups' })
  getGroupsCatalog(@Req() req: Request): Promise<GetGroupsCatalogResponseBody> {
    return this.groupsService.getGroupsCatalog(req);
  }

  /**
   * Returns eligible lecturers and students in caller's organization.
   * GET /groups/organization-candidates
   */
  @Get('organization-candidates')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get lecturers and students in the organization' })
  getOrganizationCandidates(@Req() req: Request) {
    return this.groupsService.getOrganizationCandidates(req);
  }

  /**
   * Returns public group metadata and access flags for the authenticated user.
   * GET /groups/:groupId/preview
   */
  @Get(':groupId/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get public group metadata and access flags' })
  getGroupPreview(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<GroupPreviewResponseBody> {
    return this.groupsService.getGroupPreview(req, publicGroupId);
  }

  /**
   * Hides or unhides a group on the caller's personal group list.
   * PUT /groups/:groupId/hidden
   */
  @Put(':groupId/hidden')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hide or unhide a group for the authenticated lecturer or enrolled student' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Updated hidden state for the group' })
  setGroupHidden(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: SetGroupHiddenDto): Promise<SetGroupHiddenResponseBody> {
    return this.hiddenGroupsService.setGroupHidden(req, publicGroupId, dto);
  }

  /**
   * Creates a group row when the caller presents a valid lecturer-bound session.
   * Auth is read from `maq_auth` cookie OR body `auth` field.
   */
  @Post('new')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create a new course group' })
  createGroup(
    @Req() req: Request,
    @Body() body: CreateGroupBodyDto): Promise<CreateGroupResponseBody> {
    return this.groupsService.createGroup(req, body);
  }

  /**
   * Updates an existing group owned by the authenticated lecturer.
   * PATCH /groups/:groupId
   */
  @Patch(':groupId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update an existing group owned by the lecturer' })
  updateGroup(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() body: UpdateGroupBodyDto): Promise<UpdateGroupResponseBody> {
    return this.groupsService.updateGroup(req, publicGroupId, body);
  }

  /**
   * Deletes a group and cascades all associated data.
   * DELETE /groups/:groupId
   */
  @Delete(':groupId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a course group' })
  deleteGroup(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.groupsService.deleteGroup(req, publicGroupId);
  }

  /**
   * Returns members management data: lecturer, enrolled students, available candidates.
   * GET /groups/:groupId/members-manage
   */
  @Get(':groupId/members-manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get members management data for a group' })
  getGroupMembersManage(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.groupsService.getGroupMembersManage(req, publicGroupId);
  }

  /**
   * Updates lecturer and adds/removes students from a group.
   * PATCH /groups/:groupId/members-manage
   */
  @Patch(':groupId/members-manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update group members (lecturer and students)' })
  updateGroupMembersManage(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: UpdateGroupMembersDto) {
    return this.groupsService.updateGroupMembersManage(req, publicGroupId, dto);
  }

  /**
   * Updates the shop open/closed status for the group.
   * PATCH /groups/:groupId/shop-status
   */
  @Patch(':groupId/shop-status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update the shop open/closed status for the group' })
  updateShopStatus(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() body: UpdateShopStatusDto) {
    return this.groupsService.updateShopStatus(req, publicGroupId, body);
  }

  /**
   * Returns the lives system configuration for the group.
   * GET /groups/:groupId/lives-config
   */
  @Get(':groupId/lives-config')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the lives system configuration for the group' })
  getLivesConfig(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<LivesConfigResponseBody> {
    return this.groupsService.getLivesConfig(req, publicGroupId);
  }

  /**
   * Updates the lives system configuration for the group.
   * PATCH /groups/:groupId/lives-config
   */
  @Patch(':groupId/lives-config')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update the lives system configuration for the group' })
  updateLivesConfig(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() body: UpdateLivesConfigDto): Promise<UpdateGroupResponseBody> {
    return this.groupsService.updateLivesConfig(req, publicGroupId, body);
  }

  /**
   * Returns the current entry code for a group owned by the lecturer.
   * GET /groups/:groupId/access-code
   */
  @Get(':groupId/access-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the current entry code for a lecturer-owned group' })
  getAccessCode(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<GenerateCodeResponseBody> {
    return this.groupsService.getAccessCodeForGroup(req, publicGroupId);
  }

  /**
   * Generates a new enrollment code via the enrollment codes API.
   * Auth is read from `maq_auth` cookie OR body `auth` field. Lecturer must own the group.
   */
  @Post('generate-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate a new enrollment code for a group' })
  generateCode(
    @Req() req: Request,
    @Body() body: GenerateCodeBodyDto): Promise<GenerateCodeResponseBody> {
    return this.groupsService.generateCodeForGroup(req, body);
  }

  /**
   * Validates entry code for a group and enrolls the student when auth succeeds.
   * Auth is read from `maq_auth` cookie OR query `auth` parameter.
   */
  @Get(':groupId/invite')
  @ApiOperation({ summary: 'Validate entry code and enroll the student' })
  joinGroup(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Query() query: JoinGroupQueryDto): Promise<EnrollGroupResponseBody> {
    return this.groupsEnrollmentService.enrollStudentByCode(req, publicGroupId, query);
  }

  /**
   * Lists enrollment codes for a lecturer-owned group.
   */
  @Get(':groupId/enrollment-codes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List enrollment codes for a lecturer-owned group' })
  listEnrollmentCodes(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.enrollmentCodesService.listCodesForGroup(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Returns a single enrollment code by id.
   */
  @Get(':groupId/enrollment-codes/:codeId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a single enrollment code by id' })
  getEnrollmentCode(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('codeId', ParseIntPipe) codeId: number,
    @Req() req: Request) {
    return this.enrollmentCodesService.getCodeForGroup(req, toInternalGroupId(publicGroupId), codeId);
  }

  /**
   * Creates an enrollment code with optional expiration and usage limits.
   */
  @Post(':groupId/enrollment-codes')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an enrollment code with optional expiration and usage limits' })
  createEnrollmentCode(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateEnrollmentCodeDto) {
    return this.enrollmentCodesService.createCode(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Updates enrollment code limits or active flag.
   */
  @Patch(':groupId/enrollment-codes/:codeId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update enrollment code limits or active flag' })
  updateEnrollmentCode(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('codeId', ParseIntPipe) codeId: number,
    @Req() req: Request,
    @Body() dto: UpdateEnrollmentCodeDto) {
    return this.enrollmentCodesService.updateCode(req, toInternalGroupId(publicGroupId), codeId, dto);
  }

  /**
   * Deletes an enrollment code.
   */
  @Delete(':groupId/enrollment-codes/:codeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an enrollment code' })
  async deleteEnrollmentCode(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('codeId', ParseIntPipe) codeId: number,
    @Req() req: Request): Promise<void> {
    await this.enrollmentCodesService.deleteCode(req, toInternalGroupId(publicGroupId), codeId);
  }

  // ========================================
  // BADGES CRUD
  // ========================================

  /**
   * Returns all badges for the given course group.
   * GET /groups/:groupId/badges
   */
  @Get(':groupId/badges')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get all badges for the given course group' })
  getBadges(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.badgesService.getBadgesForGroup(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Creates a badge definition for the given course group.
   * Auth is read from `maq_auth` cookie OR body `auth` field (soft token resolution).
   * POST /groups/:groupId/badges
   */
  @Post(':groupId/badges')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a badge definition for the given course group' })
  createBadge(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateBadgeDto) {
    return this.badgesService.createBadge(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Updates a badge definition.
   * PATCH /groups/:groupId/badges/:badgeId
   */
  @Patch(':groupId/badges/:badgeId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a badge definition' })
  updateBadge(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Req() req: Request,
    @Body() dto: UpdateBadgeDto) {
    return this.badgesService.updateBadge(req, toInternalGroupId(publicGroupId), badgeId, dto);
  }

  /**
   * Deletes a badge definition.
   * DELETE /groups/:groupId/badges/:badgeId
   */
  @Delete(':groupId/badges/:badgeId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a badge definition' })
  deleteBadge(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.badgesService.deleteBadge(req, toInternalGroupId(publicGroupId), badgeId, body?.auth);
  }

  // ========================================
  // BADGE TIERS CRUD
  // ========================================

  /**
   * Returns all badge tiers for the given course group ordered by `displayOrder ASC, id ASC`.
   * GET /groups/:groupId/badge-tiers
   */
  @Get(':groupId/badge-tiers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get all badge tiers for the given course group' })
  getBadgeTiers(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request): Promise<BadgeTierListItem[]> {
    return this.badgeTiersService.getTiersForGroup(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Creates a custom badge tier for the given course group.
   * POST /groups/:groupId/badge-tiers
   */
  @Post(':groupId/badge-tiers')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a custom badge tier for the given course group' })
  createBadgeTier(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateBadgeTierDto): Promise<BadgeTierEntity> {
    return this.badgeTiersService.createTier(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Atomically updates display order for badge tiers in a course group.
   * Declared before `:tierId` so `reorder` is never parsed as a tier id.
   * PATCH /groups/:groupId/badge-tiers/reorder
   */
  @Patch(':groupId/badge-tiers/reorder')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reorder badge tiers for the given course group' })
  reorderBadgeTiers(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: ReorderBadgeTiersDto): Promise<BadgeTierEntity[]> {
    return this.badgeTiersService.reorderTiers(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Updates a badge tier (name, color, or displayOrder). Works for both default and custom tiers.
   * PATCH /groups/:groupId/badge-tiers/:tierId
   */
  @Patch(':groupId/badge-tiers/:tierId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a badge tier' })
  updateBadgeTier(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('tierId', ParseIntPipe) tierId: number,
    @Req() req: Request,
    @Body() dto: UpdateBadgeTierDto): Promise<BadgeTierEntity> {
    return this.badgeTiersService.updateTier(req, toInternalGroupId(publicGroupId), tierId, dto);
  }

  /**
   * Deletes a badge tier. When badges reference it, `replacementTierId` (query or body)
   * atomically reassigns them before deletion; otherwise returns 409 Conflict.
   * DELETE /groups/:groupId/badge-tiers/:tierId
   */
  @Delete(':groupId/badge-tiers/:tierId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a badge tier (with optional badge reassignment)' })
  @ApiQuery({ name: 'replacementTierId', required: false, type: Number })
  deleteBadgeTier(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('tierId', ParseIntPipe) tierId: number,
    @Req() req: Request,
    @Query('replacementTierId') replacementTierIdQuery?: string,
    @Body() body?: DeleteBadgeTierDto): Promise<DeleteBadgeTierResponse> {
    const replacementTierId = this.resolveReplacementTierId(replacementTierIdQuery, body?.replacementTierId);
    return this.badgeTiersService.deleteTier(req, toInternalGroupId(publicGroupId), tierId, {
      replacementTierId,
      auth: body?.auth,
    });
  }

  private resolveReplacementTierId(queryValue?: string, bodyValue?: number): number | undefined {
    if (queryValue === undefined || queryValue === '') {
      return bodyValue;
    }
    if (!/^[1-9]\d*$/.test(queryValue)) {
      throw new BadRequestException('replacementTierId must be a positive integer');
    }
    const parsedQuery = Number.parseInt(queryValue, 10);
    if (bodyValue !== undefined && bodyValue !== parsedQuery) {
      throw new BadRequestException('replacementTierId in query and body must match');
    }
    return parsedQuery;
  }

  // ========================================
  // SHOP ITEM CATEGORIES CRUD
  // ========================================

  /**
   * Returns all shop item categories for the given course group.
   * GET /groups/:groupId/item-categories
   */
  @Get(':groupId/item-categories')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get all shop item categories for the given course group' })
  getItemCategories(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.itemCategoriesService.getCategoriesForGroup(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Creates a shop item category for the given course group.
   * POST /groups/:groupId/item-categories
   */
  @Post(':groupId/item-categories')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a shop item category for the given course group' })
  createItemCategory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateItemCategoryDto) {
    return this.itemCategoriesService.createCategory(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Updates a shop item category.
   * PATCH /groups/:groupId/item-categories/:categoryId
   */
  @Patch(':groupId/item-categories/:categoryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a shop item category' })
  updateItemCategory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Req() req: Request,
    @Body() dto: UpdateItemCategoryDto) {
    return this.itemCategoriesService.updateCategory(
      req,
      toInternalGroupId(publicGroupId),
      categoryId,
      dto);
  }

  /**
   * Deletes a shop item category. Items in the category become uncategorized.
   * DELETE /groups/:groupId/item-categories/:categoryId
   */
  @Delete(':groupId/item-categories/:categoryId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a shop item category; its items become uncategorized' })
  deleteItemCategory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('categoryId', ParseIntPipe) categoryId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.itemCategoriesService.deleteCategory(
      req,
      toInternalGroupId(publicGroupId),
      categoryId,
      body?.auth);
  }

  // ========================================
  // SHOP ITEMS CRUD
  // ========================================

  @Get(':groupId/shop-items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get all shop items for the given course group' })
  getShopItems(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.shopItemsService.getItemsForGroup(req, toInternalGroupId(publicGroupId));
  }

  @Post(':groupId/shop-items')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a shop item for the given course group' })
  createShopItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateShopItemDto) {
    return this.shopItemsService.createItem(req, toInternalGroupId(publicGroupId), dto);
  }

  @Post(':groupId/shop-items/from-template')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a shop item from a template' })
  createShopItemFromTemplate(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateShopItemFromTemplateDto) {
    return this.shopItemsService.createItemFromTemplate(req, toInternalGroupId(publicGroupId), dto);
  }

  @Patch(':groupId/shop-items/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a shop item' })
  updateShopItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request,
    @Body() dto: UpdateShopItemDto) {
    return this.shopItemsService.updateItem(req, toInternalGroupId(publicGroupId), itemId, dto);
  }

  @Delete(':groupId/shop-items/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a shop item' })
  deleteShopItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.shopItemsService.deleteItem(req, toInternalGroupId(publicGroupId), itemId, body?.auth);
  }

  // ========================================
  // SHOP ITEMS - STUDENT ACTIONS
  // ========================================

  @Post(':groupId/shop-items/:itemId/buy')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Buy a shop item as a student' })
  buyShopItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.shopStudentService.buyItem(req, toInternalGroupId(publicGroupId), itemId, body?.auth);
  }

  @Get(':groupId/inventory')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the student inventory for the given course group' })
  getStudentInventory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.shopStudentService.getInventory(req, toInternalGroupId(publicGroupId));
  }

  @Get(':groupId/inventory-history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the student inventory history for the given course group' })
  @ApiResponse({ status: HttpStatus.OK, type: [InventoryHistoryItemDto] })
  getStudentInventoryHistory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.shopStudentService.getInventoryHistory(req, toInternalGroupId(publicGroupId));
  }

  @Post(':groupId/inventory/:itemId/use')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Use an item from the student inventory' })
  useInventoryItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.shopStudentService.useItem(req, toInternalGroupId(publicGroupId), itemId, body?.auth);
  }

  @Delete(':groupId/inventory/:itemId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a purchased item from student inventory' })
  removePurchasedItem(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Req() req: Request) {
    return this.shopStudentService.removePurchasedItem(req, toInternalGroupId(publicGroupId), itemId);
  }

  @Delete(':groupId/inventory-history/:historyId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an entry from inventory history (used item)' })
  removeUsedItemHistory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('historyId', ParseIntPipe) historyId: number,
    @Req() req: Request) {
    return this.shopStudentService.removeUsedItemHistory(req, toInternalGroupId(publicGroupId), historyId);
  }

  // ========================================
  // RANKS CRUD
  // ========================================

  /**
   * Returns all ranks for the given course group.
   * GET /groups/:groupId/ranks
   */
  @Get(':groupId/ranks')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get all ranks for the given course group' })
  getRanks(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.ranksService.getRanksForGroup(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Creates a rank definition for the given course group.
   * Auth is read from `maq_auth` cookie OR body `auth` field (soft token resolution).
   * POST /groups/:groupId/ranks
   */
  @Post(':groupId/ranks')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a rank definition for the given course group' })
  createRank(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateRankDto) {
    return this.ranksService.createRank(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Updates a rank definition.
   * PATCH /groups/:groupId/ranks/:rankId
   */
  @Patch(':groupId/ranks/:rankId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a rank definition' })
  updateRank(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('rankId', ParseIntPipe) rankId: number,
    @Req() req: Request,
    @Body() dto: UpdateRankDto) {
    return this.ranksService.updateRank(req, toInternalGroupId(publicGroupId), rankId, dto);
  }

  /**
   * Deletes a rank definition.
   * DELETE /groups/:groupId/ranks/:rankId
   */
  @Delete(':groupId/ranks/:rankId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a rank definition' })
  deleteRank(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('rankId', ParseIntPipe) rankId: number,
    @Req() req: Request,
    @Body() body: { auth?: string }) {
    return this.ranksService.deleteRank(req, toInternalGroupId(publicGroupId), rankId, body?.auth);
  }
}
