import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard, seconds } from '@nestjs/throttler';
import type { Request } from 'express';

import { GroupStatisticsService } from './group-statistics.service';
import type { GroupStatisticsResponseBody } from './group-statistics.types';

const GROUP_STATISTICS_THROTTLE_LIMIT = 30;
const GROUP_STATISTICS_THROTTLE_TTL_SECONDS = 60;

/**
 * Provides anonymized aggregate group statistics for group members.
 */
@ApiTags('Groups')
@Controller('groups')
export class GroupStatisticsController {
  constructor(private readonly groupStatisticsService: GroupStatisticsService) {}

  @Get(':groupId/statistics')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, max-age=30')
  @UseGuards(ThrottlerGuard)
  @Throttle({
    default: {
      limit: GROUP_STATISTICS_THROTTLE_LIMIT,
      ttl: seconds(GROUP_STATISTICS_THROTTLE_TTL_SECONDS),
    },
  })
  @ApiOperation({ summary: 'Get anonymized aggregate statistics for members of a course group' })
  @ApiQuery({ name: 'refresh', required: false, type: String })
  @ApiQuery({ name: 'includeNames', required: false, type: String })
  @ApiResponse({ status: 200, description: 'Aggregated group statistics' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Only group members can view group statistics' })
  @ApiResponse({ status: 404, description: 'Group not found' })
  getGroupStatistics(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Query('refresh') refresh?: string,
    @Query('includeNames') includeNames?: string,
  ): Promise<GroupStatisticsResponseBody> {
    const forceRefresh = refresh === '1' || refresh === 'true';
    const wantsNames = includeNames === '1' || includeNames === 'true';
    return this.groupStatisticsService.getGroupStatistics(req, publicGroupId, {
      forceRefresh,
      includeNames: wantsNames,
    });
  }
}
