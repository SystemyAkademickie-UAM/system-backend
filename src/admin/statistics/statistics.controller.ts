import { Controller, Get, HttpCode, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import { STATISTICS_BASE_PATH } from '../../constants/statistics-constants';
import { AdminAccessService } from '../admin-access.service';
import {
  StatisticsActivityResponseDto,
  StatisticsOrganizationsResponseDto,
  StatisticsOverviewResponseDto,
  StatisticsPerformanceResponseDto,
  StatisticsRequirementsResponseDto,
  StatisticsSystemResponseDto,
  StatisticsTeachersResponseDto,
} from './dto/statistics-response.dto';
import {
  StatisticsOrganizationsQueryDto,
  StatisticsPerformanceQueryDto,
  StatisticsRangeQueryDto,
  StatisticsRequirementsQueryDto,
  StatisticsSystemQueryDto,
  StatisticsTeachersQueryDto,
} from './dto/statistics-query.dto';
import { StatisticsActivityService, type ActivityResponse } from './statistics-activity.service';
import { StatisticsOrganizationsService, type OrganizationsResponse } from './statistics-organizations.service';
import { StatisticsOverviewService, type OverviewResponse } from './statistics-overview.service';
import { StatisticsPerformanceService, type PerformanceResponse } from './statistics-performance.service';
import { StatisticsRequirementsService, type RequirementsResponse } from './statistics-requirements.service';
import { StatisticsSystemService, type SystemResponse } from './statistics-system.service';
import { StatisticsTeachersService, type TeachersResponse } from './statistics-teachers.service';

/**
 * Supervising-person statistics. Every handler requires the selected session role to be super.
 */
@ApiTags('Admin statistics')
@ApiCookieAuth(MAQ_SESSION_COOKIE_NAME)
@Controller(STATISTICS_BASE_PATH)
export class StatisticsController {
  constructor(
    private readonly adminAccessService: AdminAccessService,
    private readonly requirementsService: StatisticsRequirementsService,
    private readonly overviewService: StatisticsOverviewService,
    private readonly activityService: StatisticsActivityService,
    private readonly performanceService: StatisticsPerformanceService,
    private readonly teachersService: StatisticsTeachersService,
    private readonly organizationsService: StatisticsOrganizationsService,
    private readonly systemService: StatisticsSystemService,
  ) {}

  @Get('requirements')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Three deployment indicators (super only)' })
  @ApiOkResponse({ type: StatisticsRequirementsResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getRequirements(@Req() req: Request, @Query() query: StatisticsRequirementsQueryDto): Promise<RequirementsResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.requirementsService.getRequirements(query, req);
  }

  @Get('overview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Summary cards (super only)' })
  @ApiOkResponse({ type: StatisticsOverviewResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getOverview(@Req() req: Request, @Query() query: StatisticsRangeQueryDto): Promise<OverviewResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.overviewService.getOverview(query);
  }

  @Get('activity')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Daily activity series (super only)' })
  @ApiOkResponse({ type: StatisticsActivityResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getActivity(@Req() req: Request, @Query() query: StatisticsRangeQueryDto): Promise<ActivityResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.activityService.getActivity(query);
  }

  @Get('performance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Response time detail (super only)' })
  @ApiOkResponse({ type: StatisticsPerformanceResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getPerformance(@Req() req: Request, @Query() query: StatisticsPerformanceQueryDto): Promise<PerformanceResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.performanceService.getPerformance(query);
  }

  @Get('teachers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lecturers and qualifying groups (super only)' })
  @ApiOkResponse({ type: StatisticsTeachersResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getTeachers(@Req() req: Request, @Query() query: StatisticsTeachersQueryDto): Promise<TeachersResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.teachersService.getTeachers(query);
  }

  @Get('organizations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Organization table (super only)' })
  @ApiOkResponse({ type: StatisticsOrganizationsResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getOrganizations(@Req() req: Request, @Query() query: StatisticsOrganizationsQueryDto): Promise<OrganizationsResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.organizationsService.getOrganizations(query);
  }

  @Get('system')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Process, database, backup, and collector health (super only)' })
  @ApiOkResponse({ type: StatisticsSystemResponseDto })
  @ApiForbiddenResponse({ description: 'Caller is not a super admin' })
  async getSystem(@Req() req: Request, @Query() _query: StatisticsSystemQueryDto): Promise<SystemResponse> {
    await this.adminAccessService.assertSelectedSuperAdmin(req);
    return this.systemService.getSystem(req);
  }
}
