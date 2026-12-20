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
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { toInternalGroupId } from '../constants/group-api-constants';
import {
  CreateRankingRaceDto,
  FinishRankingRaceDto,
  UpdateRankingRaceDto,
} from './dto/ranking-race.dto';
import { RankingService } from './ranking.service';
import type {
  RankingGroupOverviewResponseDto,
  RankingHistoryResponseDto,
  RankingLeaderboardResponseDto,
  RankingRaceResponseDto,
  RankingRewardOptionsResponseDto,
} from './ranking.types';

@ApiTags('Ranking')
@Controller('groups/:groupId/rankings')
export class RankingController {
  constructor(private readonly rankingService: RankingService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get active, scheduled, and latest finished ranking races for a group' })
  getOverview(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<RankingGroupOverviewResponseDto> {
    return this.rankingService.getOverview(req, toInternalGroupId(publicGroupId));
  }

  @Get('history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get paginated history of older finished ranking races' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getHistory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Query('page') pageRaw: string | undefined,
    @Query('limit') limitRaw: string | undefined,
    @Req() req: Request,
  ): Promise<RankingHistoryResponseDto> {
    const page = pageRaw ? Number.parseInt(pageRaw, 10) : undefined;
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    return this.rankingService.getHistory(req, toInternalGroupId(publicGroupId), page, limit);
  }

  @Get('reward-options')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get group ranks and all group items (published or unpublished) for race setup' })
  getRewardOptions(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
  ): Promise<RankingRewardOptionsResponseDto> {
    return this.rankingService.getRewardOptions(req, toInternalGroupId(publicGroupId));
  }

  @Get(':raceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get details for a single ranking race' })
  getRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Req() req: Request,
  ): Promise<RankingRaceResponseDto> {
    return this.rankingService.getRace(req, toInternalGroupId(publicGroupId), raceId);
  }

  @Get(':raceId/leaderboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get paginated leaderboard for an active or finished ranking race' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getLeaderboard(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Query('page') pageRaw: string | undefined,
    @Query('limit') limitRaw: string | undefined,
    @Req() req: Request,
  ): Promise<RankingLeaderboardResponseDto> {
    const page = pageRaw ? Number.parseInt(pageRaw, 10) : undefined;
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    return this.rankingService.getLeaderboard(req, toInternalGroupId(publicGroupId), raceId, page, limit);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a scheduled ranking race (lecturer only)' })
  createRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Body() dto: CreateRankingRaceDto,
    @Req() req: Request,
  ): Promise<RankingRaceResponseDto> {
    return this.rankingService.createRace(req, toInternalGroupId(publicGroupId), dto);
  }

  @Patch(':raceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a scheduled ranking race (lecturer only)' })
  updateRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Body() dto: UpdateRankingRaceDto,
    @Req() req: Request,
  ): Promise<RankingRaceResponseDto> {
    return this.rankingService.updateRace(req, toInternalGroupId(publicGroupId), raceId, dto);
  }

  @Delete(':raceId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete/cancel a scheduled ranking race (lecturer only)' })
  deleteRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Req() req: Request,
  ): Promise<{ deleted: boolean }> {
    return this.rankingService.deleteRace(req, toInternalGroupId(publicGroupId), raceId);
  }

  @Post(':raceId/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually start a scheduled ranking race (lecturer only)' })
  startRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Req() req: Request,
  ): Promise<RankingRaceResponseDto> {
    return this.rankingService.startRace(req, toInternalGroupId(publicGroupId), raceId);
  }

  @Post(':raceId/finish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually finish an active ranking race with or without rewards (lecturer only)' })
  finishRace(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('raceId', ParseIntPipe) raceId: number,
    @Body() dto: FinishRankingRaceDto,
    @Req() req: Request,
  ): Promise<RankingRaceResponseDto> {
    return this.rankingService.finishRace(req, toInternalGroupId(publicGroupId), raceId, dto.awardRewards);
  }
}
