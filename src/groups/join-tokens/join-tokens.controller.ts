import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Throttle, ThrottlerGuard, seconds } from '@nestjs/throttler';

import { toInternalGroupId } from '../../constants/group-api-constants';
import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import {
  AUTH_THROTTLE_TTL_SECONDS,
  JOIN_TOKEN_CONFIRM_THROTTLE_LIMIT,
  JOIN_TOKEN_CREATE_THROTTLE_LIMIT,
  JOIN_TOKEN_PREVIEW_THROTTLE_LIMIT,
} from '../../constants/throttler-constants';
import { CreateJoinTokenDto } from './create-join-token.dto';
import type { JoinConfirmBody, JoinPreviewBody, JoinTokenListItem, JoinTokenTeacherBody } from './join-token.types';
import { JoinTokensService } from './join-tokens.service';

/**
 * Teacher QR join tokens for a course group. Does not replace enrollment codes.
 */
@ApiTags('QR join tokens')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('groups')
export class GroupJoinTokensController {
  constructor(private readonly joinTokensService: JoinTokensService) {}

  @Post(':groupId/join-tokens')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: { limit: JOIN_TOKEN_CREATE_THROTTLE_LIMIT, ttl: seconds(AUTH_THROTTLE_TTL_SECONDS) },
  })
  @ApiOperation({ summary: 'Create a QR join token for a group the caller may manage' })
  @ApiCreatedResponse({ description: 'Token created. expiresAt is null when the token never expires.' })
  @ApiBadRequestResponse({ description: 'ttlMinutes, maxUses, or label is invalid' })
  @ApiForbiddenResponse({ description: 'Caller is not the owner, an organization administrator, or a superadmin' })
  @ApiConflictResponse({ description: 'The group already has the maximum number of active join tokens' })
  create(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateJoinTokenDto,
  ): Promise<JoinTokenTeacherBody> {
    return this.joinTokensService.create(req, toInternalGroupId(publicGroupId), dto);
  }

  @Get(':groupId/join-tokens')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List QR join tokens for a group, newest first' })
  @ApiOkResponse({ description: 'Tokens with status active, expired, revoked, or exhausted' })
  @ApiForbiddenResponse({ description: 'Caller may not manage this group' })
  list(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<JoinTokenListItem[]> {
    return this.joinTokensService.list(req, toInternalGroupId(publicGroupId));
  }

  @Delete(':groupId/join-tokens/:tokenId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a QR join token. Repeating the call is a no-op.' })
  @ApiNoContentResponse({ description: 'Token revoked, or it was already revoked' })
  @ApiForbiddenResponse({ description: 'Caller may not manage this group' })
  @ApiNotFoundResponse({ description: 'Token id does not belong to this group' })
  revoke(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('tokenId', ParseIntPipe) tokenId: number,
    @Req() req: Request,
  ): Promise<void> {
    return this.joinTokensService.revoke(req, toInternalGroupId(publicGroupId), tokenId);
  }
}

/**
 * Student preview and confirm for one QR join token. Requires a logged-in session.
 */
@ApiTags('QR join tokens')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller('join')
export class JoinByTokenController {
  constructor(private readonly joinTokensService: JoinTokensService) {}

  @Get(':token')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: { limit: JOIN_TOKEN_PREVIEW_THROTTLE_LIMIT, ttl: seconds(AUTH_THROTTLE_TTL_SECONDS) },
  })
  @ApiOperation({ summary: 'Preview a QR join token for the signed-in student' })
  @ApiOkResponse({ description: 'code ready, or already_member when the student is enrolled' })
  @ApiUnauthorizedResponse({ description: 'No session. The response does not describe the group.' })
  @ApiForbiddenResponse({ description: 'code not_student or wrong_organization' })
  @ApiNotFoundResponse({ description: 'code not_found (unknown or malformed token)' })
  @ApiResponse({ status: HttpStatus.GONE, description: 'code expired, revoked, or exhausted' })
  preview(@Param('token') token: string, @Req() req: Request): Promise<JoinPreviewBody> {
    return this.joinTokensService.preview(req, token);
  }

  @Post(':token')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: { limit: JOIN_TOKEN_CONFIRM_THROTTLE_LIMIT, ttl: seconds(AUTH_THROTTLE_TTL_SECONDS) },
  })
  @ApiOperation({ summary: 'Confirm enrollment with a QR join token' })
  @ApiOkResponse({ description: 'code enrolled, or already_member when no use is consumed' })
  @ApiUnauthorizedResponse({ description: 'No session' })
  @ApiForbiddenResponse({ description: 'code not_student or wrong_organization' })
  @ApiNotFoundResponse({ description: 'code not_found (unknown or malformed token)' })
  @ApiResponse({ status: HttpStatus.GONE, description: 'code expired, revoked, or exhausted' })
  confirm(@Param('token') token: string, @Req() req: Request): Promise<JoinConfirmBody> {
    return this.joinTokensService.confirm(req, token);
  }
}
