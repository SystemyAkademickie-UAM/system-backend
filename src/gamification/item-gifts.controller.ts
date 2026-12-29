import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { toInternalGroupId } from '../constants/group-api-constants';
import { CreateItemGiftDto } from './dto/item-gift.dto';
import {
  type ClaimItemGiftResponse,
  ItemGiftsService,
  type PendingItemGiftResponse,
  type SentItemGiftResponse,
} from './item-gifts.service';

@ApiTags('Item gifts')
@Controller('groups')
export class ItemGiftsController {
  constructor(private readonly itemGiftsService: ItemGiftsService) {}

  @Post(':groupId/gifts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Gift an item to an enrolled student with an optional message' })
  @ApiResponse({ status: 201, description: 'Gift created and queued for the student to claim' })
  sendGift(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: CreateItemGiftDto,
  ): Promise<SentItemGiftResponse> {
    return this.itemGiftsService.sendGift(req, toInternalGroupId(publicGroupId), dto);
  }

  @Get(':groupId/gifts/pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List unclaimed gifts for the authenticated student in a group' })
  @ApiResponse({ status: 200, description: 'Pending gifts waiting to be claimed' })
  listPendingGifts(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<{ gifts: PendingItemGiftResponse[] }> {
    return this.itemGiftsService.listPendingGifts(req, toInternalGroupId(publicGroupId));
  }

  @Post(':groupId/gifts/:giftId/claim')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Claim a pending gift into the student inventory' })
  @ApiResponse({ status: 200, description: 'Gift claimed and added to inventory' })
  claimGift(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('giftId', ParseIntPipe) giftId: number,
    @Req() req: Request,
  ): Promise<ClaimItemGiftResponse> {
    return this.itemGiftsService.claimGift(req, toInternalGroupId(publicGroupId), giftId);
  }

  @Get(':groupId/gifts/sent')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List gifts sent in the group (lecturer/admin/super)' })
  @ApiResponse({ status: 200, description: 'Sent gifts history' })
  listSentGifts(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<{ gifts: SentItemGiftResponse[] }> {
    return this.itemGiftsService.listSentGifts(req, toInternalGroupId(publicGroupId));
  }
}
