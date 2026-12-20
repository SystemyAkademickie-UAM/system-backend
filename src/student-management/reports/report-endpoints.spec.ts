import { BadRequestException, ForbiddenException, NotFoundException, StreamableFile } from '@nestjs/common';
import { buildContentDisposition } from '../../common/content-disposition.util';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';

import { GroupGamificationReportService } from '../group-gamification-report.service';
import { ShopReportDetailFlag } from '../group-report-format';
import { ShopStudentService } from '../../gamification/shop-student-service';
import { StudentBadgesService } from '../student-badges-service';
import { StudentManagementController } from '../student-management-controller';
import { StudentManagementService } from '../student-management-service';
import { StudentProgressService } from '../student-progress-service';
import { StageTemplateService } from '../stage-template.service';
import { buildCompletionReport } from './completion-report.model';
import type { CompletionMatrixReport } from './completion-report.types';
import { ReportDownloadFlag, ReportFormat, ReportLang } from './report-format';
import { ReportPdfService } from './report-pdf.service';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_STAGE,
} from './report-types';
import { ReportsService } from '../reports-service';

const GENERATED_AT = '2026-12-14T12:00:00.000Z';
const FILE_BASE: Record<string, string> = {
  completions: 'raport-zaliczenia-quest-group-2026-12-14',
  stage: 'raport-etap-stage-2-quest-group-2026-12-14',
  participant: 'raport-uczestnik-kowalski-quest-group-2026-12-14',
  gamification: 'raport-grupa-quest-group-2026-12-14',
  shop: 'raport-sklep-quest-group-2026-12-14',
};

function matrix(type: 'completions' | 'stage' | 'participant'): CompletionMatrixReport {
  const built = buildCompletionReport({
    generatedAt: GENERATED_AT,
    publicGroupId: 100007,
    groupName: 'Quest Group',
    scope: { type: REPORT_TYPE_COMPLETIONS },
    students: [{ accountId: 11, name: 'Jan', surname: 'Kowalski', nickname: '' }],
    stageActivities: type === REPORT_TYPE_PARTICIPANT
      ? [{ stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' }]
      : [],
    completions: new Set<string>(),
  });
  if (type === REPORT_TYPE_STAGE) {
    return { ...built, scope: { type: REPORT_TYPE_STAGE, stage: { id: 2, name: 'Stage 2' } } };
  }
  if (type === REPORT_TYPE_PARTICIPANT) {
    const student = built.students[0];
    return {
      ...built,
      scope: {
        type: REPORT_TYPE_PARTICIPANT,
        participant: {
          accountId: student.accountId,
          name: student.name,
          surname: student.surname,
          nickname: student.nickname,
        },
      },
    };
  }
  return built;
}

describe('StudentManagementController report formats', () => {
  let controller: StudentManagementController;
  let reports: {
    loadGroupReport: jest.Mock;
    loadStageReport: jest.Mock;
    loadParticipantReport: jest.Mock;
  };
  let gamification: {
    getGroupGamificationReport: jest.Mock;
    renderGamificationCsv: jest.Mock;
    getGroupShopReport: jest.Mock;
    renderShopCsv: jest.Mock;
  };
  const request = {} as Request;
  const gamificationModel = {
    generatedAt: GENERATED_AT,
    group: { id: 100007, name: 'Quest Group' },
    activities: [],
    students: [],
  };
  const shopModel = {
    generatedAt: GENERATED_AT,
    group: { id: 100007, name: 'Quest Group', shopOpen: true },
    items: [],
    totals: {
      purchases: 0,
      uses: 0,
      revenue: 0,
      distinctBuyers: 0,
      itemsListed: 0,
      itemsNeverBought: 0,
    },
  };

  beforeEach(async () => {
    reports = {
      loadGroupReport: jest.fn().mockResolvedValue(matrix('completions')),
      loadStageReport: jest.fn().mockResolvedValue(matrix('stage')),
      loadParticipantReport: jest.fn().mockResolvedValue(matrix('participant')),
    };
    gamification = {
      getGroupGamificationReport: jest.fn().mockResolvedValue(gamificationModel),
      renderGamificationCsv: jest.fn().mockReturnValue('csv'),
      getGroupShopReport: jest.fn().mockResolvedValue(shopModel),
      renderShopCsv: jest.fn().mockReturnValue('shop-csv'),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StudentManagementController],
      providers: [
        { provide: StudentManagementService, useValue: {} },
        { provide: StudentBadgesService, useValue: {} },
        { provide: StudentProgressService, useValue: {} },
        { provide: StageTemplateService, useValue: {} },
        { provide: ReportsService, useValue: reports },
        { provide: GroupGamificationReportService, useValue: gamification },
        ReportPdfService,
        { provide: ShopStudentService, useValue: {} },
      ],
    }).compile();
    controller = module.get(StudentManagementController);
  });

  function response(): Response & { setHeader: jest.Mock } {
    return { setHeader: jest.fn() } as unknown as Response & { setHeader: jest.Mock };
  }

  async function readFile(file: StreamableFile): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of file.getStream()) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async function call(
    type: string,
    format: ReportFormat | undefined,
    res: Response,
    download?: ReportDownloadFlag,
  ): Promise<unknown> {
    const lang = ReportLang.Pl;
    switch (type) {
      case 'completions':
        return controller.getGroupReport(100007, format, request, res, lang, download);
      case 'stage':
        return controller.getStageReport(100007, 2, format, request, res, lang, download);
      case 'participant':
        return controller.getStudentReport(100007, 11, format, request, res, lang, download);
      case 'gamification':
        return controller.getGamificationReport(100007, format, request, res, lang, download);
      case 'shop':
        return controller.getShopReport(
          100007,
          format,
          ShopReportDetailFlag.On,
          request,
          res,
          lang,
          download,
        );
      default:
        throw new Error(type);
    }
  }

  it.each(['completions', 'stage', 'participant', 'gamification', 'shop'])(
    'serves %s as csv, json, xml, and pdf',
    async (type) => {
      const csvResponse = response();
      const csv = await call(type, ReportFormat.Csv, csvResponse);
      expect(typeof csv).toBe('string');
      expect(csvResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
      expect(csvResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(csvResponse.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
      expect(csvResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        buildContentDisposition(`${FILE_BASE[type]}.csv`),
      );

      const jsonResponse = response();
      const json = await call(type, ReportFormat.Json, jsonResponse);
      expect(jsonResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(jsonResponse.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
      expect(jsonResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'application/json; charset=utf-8');
      expect(jsonResponse.setHeader.mock.calls.some((entry) => entry[0] === 'Content-Disposition')).toBe(false);
      expect(json).toEqual(expect.objectContaining({ generatedAt: GENERATED_AT }));

      const downloadResponse = response();
      const downloaded = await call(type, ReportFormat.Json, downloadResponse, ReportDownloadFlag.On);
      expect(downloaded).toBe(JSON.stringify(json, null, 2));
      expect(downloadResponse.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/json; charset=utf-8',
      );
      expect(downloadResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        buildContentDisposition(`${FILE_BASE[type]}.json`),
      );

      const xmlResponse = response();
      const xml = await call(type, ReportFormat.Xml, xmlResponse);
      expect(String(xml).startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
      expect(xmlResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'application/xml; charset=utf-8');
      expect(xmlResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        buildContentDisposition(`${FILE_BASE[type]}.xml`),
      );

      const pdfResponse = response();
      const pdf = await call(type, ReportFormat.Pdf, pdfResponse);
      expect(pdf).toBeInstanceOf(StreamableFile);
      const bytes = await readFile(pdf as StreamableFile);
      expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
      expect(bytes.toString('latin1').includes('%%EOF')).toBe(true);
      expect(pdfResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
      expect(pdfResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(pdfResponse.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
      expect(pdfResponse.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        buildContentDisposition(`${FILE_BASE[type]}.pdf`),
      );
    },
  );

  it('ignores gamification filters unless the format is pdf', async () => {
    const csvResponse = response();
    const csv = await controller.getGamificationReport(
      100007,
      ReportFormat.Csv,
      request,
      csvResponse,
      ReportLang.Pl,
      undefined,
      'not-a-rank',
    );
    expect(typeof csv).toBe('string');
    expect(gamification.getGroupShopReport).not.toHaveBeenCalled();

    await expect(controller.getGamificationReport(
      100007,
      ReportFormat.Pdf,
      request,
      response(),
      ReportLang.Pl,
      undefined,
      '99',
    )).rejects.toBeInstanceOf(BadRequestException);
    expect(gamification.getGroupShopReport).not.toHaveBeenCalled();
  });

  it('keeps the old defaults: csv for the three matrix reports, json for gamification and shop', async () => {
    const groupResponse = response();
    const groupCsv = await call('completions', undefined, groupResponse);
    expect(String(groupCsv).startsWith('\uFEFFStudent')).toBe(true);
    expect(groupResponse.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      buildContentDisposition(`${FILE_BASE.completions}.csv`),
    );

    const stageResponse = response();
    await call('stage', undefined, stageResponse);
    expect(stageResponse.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      buildContentDisposition(`${FILE_BASE.stage}.csv`),
    );

    const studentResponse = response();
    const studentCsv = await call('participant', undefined, studentResponse);
    expect(String(studentCsv)).toContain('Student;Stage;Activity;Completed');
    expect(studentResponse.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      buildContentDisposition(`${FILE_BASE.participant}.csv`),
    );

    const gamificationResponse = response();
    const gamificationJson = await call('gamification', undefined, gamificationResponse);
    expect(gamificationJson).toBe(gamificationModel);
    expect(gamificationResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(gamificationResponse.setHeader.mock.calls.some((entry) => entry[0] === 'Content-Disposition')).toBe(false);
    expect(gamification.renderGamificationCsv).not.toHaveBeenCalled();

    const shopResponse = response();
    const shopJson = await call('shop', undefined, shopResponse);
    expect(shopJson).toBe(shopModel);
    expect(gamification.getGroupShopReport).toHaveBeenCalledWith(request, 7, true);
    expect(shopResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(shopResponse.setHeader.mock.calls.some((entry) => entry[0] === 'Content-Disposition')).toBe(false);
  });

  it.each(['completions', 'stage', 'participant', 'gamification', 'shop'])(
    'propagates 403 and 404 for %s',
    async (type) => {
      const forbidden = new ForbiddenException('Not authorized');
      const missing = new NotFoundException('Group 7 not found');
      reports.loadGroupReport.mockRejectedValue(forbidden);
      reports.loadStageReport.mockRejectedValue(forbidden);
      reports.loadParticipantReport.mockRejectedValue(forbidden);
      gamification.getGroupGamificationReport.mockRejectedValue(forbidden);
      gamification.getGroupShopReport.mockRejectedValue(forbidden);
      await expect(call(type, ReportFormat.Json, response())).rejects.toBeInstanceOf(ForbiddenException);

      reports.loadGroupReport.mockRejectedValue(missing);
      reports.loadStageReport.mockRejectedValue(missing);
      reports.loadParticipantReport.mockRejectedValue(missing);
      gamification.getGroupGamificationReport.mockRejectedValue(missing);
      gamification.getGroupShopReport.mockRejectedValue(missing);
      await expect(call(type, ReportFormat.Csv, response())).rejects.toBeInstanceOf(NotFoundException);
    },
  );
});
