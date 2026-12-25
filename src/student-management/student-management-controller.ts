import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { buildContentDisposition } from '../common/content-disposition.util';
import { toInternalGroupId } from '../constants/group-api-constants';
import {
  REPORT_CACHE_CONTROL,
  REPORT_CONTENT_TYPE_PDF,
  REPORT_CONTENT_TYPE_ZIP,
  REPORT_NOSNIFF,
  ZIP_EXTENSION,
} from '../constants/group-report-constants';
import { GroupStatisticsService } from '../groups/statistics/group-statistics.service';
import { GroupGamificationReportService } from './group-gamification-report.service';
import type {
  GroupGamificationDownloadReport,
  GroupGamificationReport,
  GroupShopReport,
} from './group-gamification-report.types';
import { buildGamificationCsvZip } from './reports/gamification-csv-zip';
import { toGroupReportStatistics, type GroupReportStatistics } from './reports/group-report-statistics';
import { buildReportFilename } from './reports/report-filename.util';
import { ShopReportDetailFlag } from './group-report-format';
import { parseGamificationPdfFilters, type GamificationPdfFilterInput } from './reports/report-pdf.filters';
import { ReportPdfService } from './reports/report-pdf.service';
import { renderReport, reportDownloadFilename, type RenderedReport } from './reports/render-report';
import { ReportDownloadFlag, ReportFormat, ReportLang } from './reports/report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
  type ReportType,
} from './reports/report-types';
import { ReportsService } from './reports-service';
import { StudentBadgesService } from './student-badges-service';
import { StudentManagementService } from './student-management-service';
import { StudentProgressService } from './student-progress-service';
import { StageTemplateService } from './stage-template.service';
import { StageTemplateApplyDto, StageTemplatePreviewDto } from './dto/stage-template.dto';
import { ShopStudentService } from '../gamification/shop-student-service';
import { InventoryHistoryItemDto } from '../gamification/dto/inventory-history.dto';
import { BulkUpdateStudentsDto } from './dto/bulk-update-student.dto';
import { BulkUpdateLivesDto } from './dto/bulk-update-lives.dto';
import { SetActivityCompletionsDto } from './dto/set-activity-completions.dto';

/**
 * Participant management API for lecturers (Panel Zarządzania Uczestnikami).
 * All endpoints require lecturer authorization.
 */
@ApiTags('Student management')
@Controller('groups')
export class StudentManagementController {
  constructor(
    private readonly studentManagementService: StudentManagementService,
    private readonly studentBadgesService: StudentBadgesService,
    private readonly studentProgressService: StudentProgressService,
    private readonly stageTemplateService: StageTemplateService,
    private readonly reportsService: ReportsService,
    private readonly groupGamificationReportService: GroupGamificationReportService,
    private readonly reportPdfService: ReportPdfService,
    private readonly groupStatisticsService: GroupStatisticsService,
    private readonly shopStudentService: ShopStudentService) {}

  // ── Part 1: Student list table ──────────────────────────────────────

  /**
   * Returns participants enrolled in the group with their stats.
   */
  @Get(':groupId/students')
  @ApiOperation({ summary: 'List participants enrolled in the group with their stats' })
  getStudents(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.studentManagementService.getStudents(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Returns limited participant list accessible to enrolled students and lecturers.
   */
  @Get(':groupId/participants')
  @ApiOperation({ summary: 'List limited participant data for enrolled students and lecturers' })
  getParticipants(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.studentManagementService.getParticipants(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Alias endpoint for rank path members accessible to enrolled students and lecturers.
   */
  @Get(':groupId/rank-path-members')
  @ApiOperation({ summary: 'List rank path members for enrolled students and lecturers (alias)' })
  getRankPathMembers(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request) {
    return this.studentManagementService.getParticipants(req, toInternalGroupId(publicGroupId));
  }

  /**
   * Bulk-updates student stats (currency, totalEarned, rankId) from the table save button.
   */
  @Patch(':groupId/students/bulk-update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bulk-update student stats (currency, totalEarned, rankId)' })
  bulkUpdate(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: BulkUpdateStudentsDto) {
    return this.studentManagementService.bulkUpdate(req, toInternalGroupId(publicGroupId), dto);
  }

  /**
   * Removes a student from the group (cascading related data transactionally).
   */
  @Delete(':groupId/students/:accountId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a student from the group (cascading related data)' })
  removeStudent(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.studentManagementService.removeStudent(req, toInternalGroupId(publicGroupId), accountId);
  }

  /**
   * Increases student lives by 1 (+1).
   */
  @Post(':groupId/students/:accountId/lives/increment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Increase student lives by 1' })
  incrementLives(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.studentManagementService.incrementLives(req, toInternalGroupId(publicGroupId), accountId);
  }

  /**
   * Decreases student lives by 1 (-1).
   */
  @Post(':groupId/students/:accountId/lives/decrement')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decrease student lives by 1' })
  decrementLives(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.studentManagementService.decrementLives(req, toInternalGroupId(publicGroupId), accountId);
  }

  /**
   * Bulk-updates lives for multiple students (PATCH, arbitrary delta, livesMax-capped).
   */
  @Patch(':groupId/students/lives/bulk-update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk-update lives for multiple students (arbitrary delta, capped to group livesMax)',
    description:
      'students must be non-empty and at most 200 items. Response includes skippedAccountIds for account IDs not enrolled in the group.',
  })
  bulkUpdateLives(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Req() req: Request,
    @Body() dto: BulkUpdateLivesDto) {
    return this.studentManagementService.bulkUpdateLives(req, toInternalGroupId(publicGroupId), dto);
  }

  // ── Part 2: Badge management pop-up ─────────────────────────────────

  /**
   * Returns all group badges with an `isEarned` flag for the specified student.
   */
  @Get(':groupId/students/:accountId/badges')
  @ApiOperation({ summary: 'List group badges with an isEarned flag for the student' })
  getStudentBadges(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.studentBadgesService.getStudentBadges(
      req,
      toInternalGroupId(publicGroupId),
      accountId);
  }

  /**
   * Toggles (grants/revokes) a badge for the student, adjusting currency reward.
   */
  @Post(':groupId/students/:accountId/badges/:badgeId/toggle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle (grant/revoke) a badge for the student' })
  toggleBadge(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('badgeId', ParseIntPipe) badgeId: number,
    @Req() req: Request) {
    return this.studentBadgesService.toggleBadge(
      req,
      toInternalGroupId(publicGroupId),
      accountId,
      badgeId);
  }

  // ── Part 3: Progress management pop-up ──────────────────────────────

  /**
   * Returns account IDs that completed a group activity (single query on activity_backlog).
   */
  @Get(':groupId/activities/:activityId/completions')
  @ApiOperation({ summary: 'List account IDs that completed a group activity' })
  getActivityCompletions(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('activityId', ParseIntPipe) activityId: number,
    @Req() req: Request) {
    return this.studentProgressService.getActivityCompletions(
      req,
      toInternalGroupId(publicGroupId),
      activityId);
  }

  /**
   * Sets the target completion set for a group activity (transactional grant/revoke).
   */
  @Patch(':groupId/activities/:activityId/completions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set the target completion set for a group activity' })
  setActivityCompletions(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('activityId', ParseIntPipe) activityId: number,
    @Req() req: Request,
    @Body() dto: SetActivityCompletionsDto) {
    return this.studentProgressService.setActivityCompletions(
      req,
      toInternalGroupId(publicGroupId),
      activityId,
      dto);
  }

  /**
   * Returns inventory (earned shop items) for the specified student.
   */
  @Get(':groupId/students/:accountId/inventory')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get inventory for a specific student in the group' })
  getStudentInventory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.shopStudentService.getInventoryForAccount(
      req,
      toInternalGroupId(publicGroupId),
      accountId);
  }

  @Get(':groupId/students/:accountId/inventory-history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get inventory history for a specific student in the group' })
  @ApiResponse({ status: HttpStatus.OK, type: [InventoryHistoryItemDto] })
  getStudentInventoryHistory(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.shopStudentService.getInventoryHistoryForAccount(
      req,
      toInternalGroupId(publicGroupId),
      accountId);
  }

  /**
   * Returns the progress tree (stages → activities with `isCompleted` flags).
   */
  @Get(':groupId/students/:accountId/progress')
  @ApiOperation({ summary: 'Get the progress tree (stages and activities with completion flags)' })
  getStudentProgress(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Req() req: Request) {
    return this.studentProgressService.getStudentProgress(
      req,
      toInternalGroupId(publicGroupId),
      accountId);
  }

  /**
   * Toggles the completion status of an activity for the student.
   */
  @Post(':groupId/students/:accountId/activities/:activityId/toggle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle the completion status of an activity for the student' })
  toggleActivity(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('activityId', ParseIntPipe) activityId: number,
    @Req() req: Request) {
    return this.studentProgressService.toggleActivity(
      req,
      toInternalGroupId(publicGroupId),
      accountId,
      activityId);
  }

  // ── Part 3b: Stage CSV template export / preview / apply ───────────

  @Get(':groupId/stages/:stageId/template')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Download semicolon-separated CSV template for a stage' })
  async downloadStageTemplate(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('stageId', ParseIntPipe) stageId: number,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const file = await this.stageTemplateService.exportStageTemplateCsv(
      req,
      toInternalGroupId(publicGroupId),
      stageId,
    );
    res.setHeader('Cache-Control', REPORT_CACHE_CONTROL);
    res.setHeader('X-Content-Type-Options', REPORT_NOSNIFF);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', buildContentDisposition(file.filename));
    return file.content;
  }

  @Post(':groupId/stages/:stageId/template/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Preview differences and completions to grant from a stage CSV template' })
  previewStageTemplate(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('stageId', ParseIntPipe) stageId: number,
    @Req() req: Request,
    @Body() dto: StageTemplatePreviewDto,
  ) {
    return this.stageTemplateService.previewStageTemplate(
      req,
      toInternalGroupId(publicGroupId),
      stageId,
      dto.csvContent,
    );
  }

  @Post(':groupId/stages/:stageId/template/apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply additive activity completions from a stage CSV template' })
  applyStageTemplate(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('stageId', ParseIntPipe) stageId: number,
    @Req() req: Request,
    @Body() dto: StageTemplateApplyDto,
  ) {
    return this.stageTemplateService.applyStageTemplate(
      req,
      toInternalGroupId(publicGroupId),
      stageId,
      dto.csvContent,
      dto.createMissingActivities,
    );
  }

  // ── Part 4: Completion reports (group, stage, participant) ─────────

  /**
   * Group completions report. Defaults to CSV. format=csv|json|xml|pdf, lang=pl|en, download=1.
   */
  @Get(':groupId/reports/group')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Group completions report for the owner lecturer, an administrator, or super' })
  async getGroupReport(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Query('format', new ParseEnumPipe(ReportFormat, { optional: true })) format: ReportFormat | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('lang', new ParseEnumPipe(ReportLang, { optional: true })) lang?: ReportLang,
    @Query('download', new ParseEnumPipe(ReportDownloadFlag, { optional: true })) download?: ReportDownloadFlag,
  ): Promise<unknown> {
    const model = await this.reportsService.loadGroupReport(req, toInternalGroupId(publicGroupId));
    return this.sendReport(
      res,
      REPORT_TYPE_COMPLETIONS,
      model,
      format ?? ReportFormat.Csv,
      publicGroupId,
      lang,
      download,
    );
  }

  /**
   * Stage completions report. Defaults to CSV.
   */
  @Get(':groupId/reports/stage/:stageId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stage completions report for the owner lecturer, an administrator, or super' })
  async getStageReport(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('stageId', ParseIntPipe) stageId: number,
    @Query('format', new ParseEnumPipe(ReportFormat, { optional: true })) format: ReportFormat | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('lang', new ParseEnumPipe(ReportLang, { optional: true })) lang?: ReportLang,
    @Query('download', new ParseEnumPipe(ReportDownloadFlag, { optional: true })) download?: ReportDownloadFlag,
  ): Promise<unknown> {
    const model = await this.reportsService.loadStageReport(
      req,
      toInternalGroupId(publicGroupId),
      stageId,
    );
    return this.sendReport(
      res,
      REPORT_TYPE_STAGE,
      model,
      format ?? ReportFormat.Csv,
      publicGroupId,
      lang,
      download,
    );
  }

  /**
   * Participant progress report. Defaults to CSV.
   */
  @Get(':groupId/reports/student/:accountId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Participant report for the owner lecturer, an administrator, or super' })
  async getStudentReport(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query('format', new ParseEnumPipe(ReportFormat, { optional: true })) format: ReportFormat | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('lang', new ParseEnumPipe(ReportLang, { optional: true })) lang?: ReportLang,
    @Query('download', new ParseEnumPipe(ReportDownloadFlag, { optional: true })) download?: ReportDownloadFlag,
  ): Promise<unknown> {
    const model = await this.reportsService.loadParticipantReport(
      req,
      toInternalGroupId(publicGroupId),
      accountId,
    );
    return this.sendReport(
      res,
      REPORT_TYPE_PARTICIPANT,
      model,
      format ?? ReportFormat.Csv,
      publicGroupId,
      lang,
      download,
    );
  }

  // ── Part 5: Group gamification and shop reports ────────────────────
  // reports/gamification supersedes reports/group when the full group state is needed.

  /**
   * Whole-group gamification report. Defaults to JSON.
   */
  @Get(':groupId/reports/gamification')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Group gamification report for the lecturer, an administrator, or super' })
  async getGamificationReport(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Query('format', new ParseEnumPipe(ReportFormat, { optional: true })) format: ReportFormat | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('lang', new ParseEnumPipe(ReportLang, { optional: true })) lang?: ReportLang,
    @Query('download', new ParseEnumPipe(ReportDownloadFlag, { optional: true })) download?: ReportDownloadFlag,
    @Query('rankId') rankId?: string,
    @Query('stageId') stageId?: string,
    @Query('onlyIncomplete') onlyIncomplete?: string,
    @Query('q') q?: string,
  ): Promise<unknown> {
    const resolvedFormat = format ?? ReportFormat.Json;
    const internalGroupId = toInternalGroupId(publicGroupId);
    const report = await this.groupGamificationReportService.getGroupGamificationReport(req, internalGroupId);
    const resolvedLang = lang ?? ReportLang.Pl;
    const filters: GamificationPdfFilterInput | undefined = resolvedFormat === ReportFormat.Pdf
      ? { rankId, stageId, onlyIncomplete, q }
      : undefined;
    if (filters !== undefined) {
      parseGamificationPdfFilters(report, filters);
    }
    const isJsonDownload = resolvedFormat === ReportFormat.Json && download === ReportDownloadFlag.On;
    const needsExtras = resolvedFormat === ReportFormat.Xml
      || resolvedFormat === ReportFormat.Pdf
      || resolvedFormat === ReportFormat.Csv
      || isJsonDownload;
    const includePurchases = resolvedFormat === ReportFormat.Xml || isJsonDownload;
    const shop = needsExtras
      ? await this.groupGamificationReportService.getGroupShopReport(req, internalGroupId, includePurchases)
      : undefined;
    const statistics = needsExtras
      ? toGroupReportStatistics(await this.groupStatisticsService.getComputedGroupStatistics(internalGroupId))
      : undefined;
    if (resolvedFormat === ReportFormat.Csv) {
      if (shop === undefined || statistics === undefined) {
        throw new Error('Gamification CSV ZIP requires shop and statistics');
      }
      return this.sendGamificationZip(res, report, shop, statistics, resolvedLang);
    }
    const model: GroupGamificationReport | GroupGamificationDownloadReport =
      shop !== undefined && statistics !== undefined
        ? { ...report, shop, statistics }
        : report;
    return this.sendReport(
      res,
      REPORT_TYPE_GAMIFICATION,
      model,
      resolvedFormat,
      publicGroupId,
      lang,
      download,
      (csvModel) => this.groupGamificationReportService.renderGamificationCsv(csvModel as GroupGamificationReport),
      filters,
      shop,
      statistics,
    );
  }

  /**
   * Group shop report. Defaults to JSON.
   * detail=1 adds the purchase log and, for CSV, replaces the item table with that log.
   */
  @Get(':groupId/reports/shop')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Group shop report for the lecturer, an administrator, or super' })
  async getShopReport(
    @Param('groupId', ParseIntPipe) publicGroupId: number,
    @Query('format', new ParseEnumPipe(ReportFormat, { optional: true })) format: ReportFormat | undefined,
    @Query('detail', new ParseEnumPipe(ShopReportDetailFlag, { optional: true })) detail: ShopReportDetailFlag | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Query('lang', new ParseEnumPipe(ReportLang, { optional: true })) lang?: ReportLang,
    @Query('download', new ParseEnumPipe(ReportDownloadFlag, { optional: true })) download?: ReportDownloadFlag,
  ): Promise<unknown> {
    const includePurchases = detail === ShopReportDetailFlag.On;
    const report = await this.groupGamificationReportService.getGroupShopReport(
      req,
      toInternalGroupId(publicGroupId),
      includePurchases,
    );
    return this.sendReport(
      res,
      REPORT_TYPE_SHOP,
      report,
      format ?? ReportFormat.Json,
      publicGroupId,
      lang,
      download,
      (model) => this.groupGamificationReportService.renderShopCsv(
        model as GroupShopReport,
        lang ?? ReportLang.Pl,
      ),
    );
  }

  private async sendReport(
    res: Response,
    type: ReportType,
    model: object,
    format: ReportFormat,
    publicGroupId: number,
    lang: ReportLang | undefined,
    download: ReportDownloadFlag | undefined,
    renderCsv?: (model: object) => string,
    pdfFilters?: GamificationPdfFilterInput,
    shop?: GroupShopReport,
    statistics?: GroupReportStatistics,
  ): Promise<unknown> {
    const options = {
      publicGroupId,
      lang: lang ?? ReportLang.Pl,
      download: download === ReportDownloadFlag.On,
      renderCsv,
    };
    if (format === ReportFormat.Pdf) {
      const filename = reportDownloadFilename(type, model, format, options);
      const buffer = await this.reportPdfService.render({
        type,
        model,
        lang: options.lang,
        filters: pdfFilters,
        shop,
        statistics,
      });
      this.applyReportHeaders(res, {
        body: buffer,
        contentType: REPORT_CONTENT_TYPE_PDF,
        attachment: true,
        filename,
      });
      return new StreamableFile(buffer, {
        type: REPORT_CONTENT_TYPE_PDF,
        disposition: buildContentDisposition(filename),
        length: buffer.length,
      });
    }
    const rendered = renderReport(type, model, format, options);
    this.applyReportHeaders(res, rendered);
    return rendered.body;
  }

  private sendGamificationZip(
    res: Response,
    report: GroupGamificationReport,
    shop: GroupShopReport,
    statistics: GroupReportStatistics,
    lang: ReportLang,
  ): StreamableFile {
    const zip = buildGamificationCsvZip({
      report,
      shop,
      statistics,
      lang,
      renderParticipantsCsv: (model, csvLang) =>
        this.groupGamificationReportService.renderGamificationCsv(model, csvLang),
      renderShopItemsCsv: (model, csvLang) =>
        this.groupGamificationReportService.renderShopCsv(model, csvLang),
    });
    const filename = buildReportFilename({
      lang,
      type: REPORT_TYPE_GAMIFICATION,
      groupName: report.group.name,
      groupId: report.group.id,
      generatedAt: report.generatedAt,
      extension: ZIP_EXTENSION,
    });
    this.applyReportHeaders(res, {
      body: zip,
      contentType: REPORT_CONTENT_TYPE_ZIP,
      attachment: true,
      filename,
    });
    return new StreamableFile(zip, {
      type: REPORT_CONTENT_TYPE_ZIP,
      disposition: buildContentDisposition(filename),
      length: zip.length,
    });
  }

  private applyReportHeaders(res: Response, rendered: RenderedReport): void {
    res.setHeader('Cache-Control', REPORT_CACHE_CONTROL);
    res.setHeader('X-Content-Type-Options', REPORT_NOSNIFF);
    res.setHeader('Content-Type', rendered.contentType);
    if (!rendered.attachment || rendered.filename === undefined) {
      return;
    }
    res.setHeader('Content-Disposition', buildContentDisposition(rendered.filename));
  }
}
