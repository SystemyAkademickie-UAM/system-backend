import { BadRequestException, ForbiddenException, NotFoundException, ParseEnumPipe, StreamableFile } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request, Response } from 'express';

import { ZipStore } from '../common/zip-store.util';
import { GroupStatisticsService } from '../groups/statistics/group-statistics.service';
import { GroupGamificationReportService } from './group-gamification-report.service';
import { GroupReportFormat, ShopReportDetailFlag } from './group-report-format';
import { ReportDownloadFlag, ReportFormat, ReportLang } from './reports/report-format';
import { ReportPdfService } from './reports/report-pdf.service';
import { ReportsService } from './reports-service';
import { ShopStudentService } from '../gamification/shop-student-service';
import { StudentBadgesService } from './student-badges-service';
import { StudentManagementController } from './student-management-controller';
import { StudentManagementService } from './student-management-service';
import { StudentProgressService } from './student-progress-service';
import { StageTemplateService } from './stage-template.service';

const EMPTY_STATISTICS = {
  groupId: 100007,
  generatedAt: '2026-12-14T12:00:00.000Z',
  cacheTtlSeconds: 60,
  currencyMeta: { name: null, emoji: null },
  members: { enrolledStudents: 0, activeLast7Days: 0, activeLast30Days: 0, postsPublished: 0 },
  currency: {
    totalEarned: 0,
    totalCurrentBalance: 0,
    totalSpent: 0,
    averageEarned: 0,
    averageBalance: 0,
    medianEarned: 0,
    maxCurrentBalance: 0,
    maxTotalEarned: 0,
  },
  badges: {
    totalAvailable: 0,
    totalEarned: 0,
    uniqueBadgesEarned: 0,
    studentsWithBadge: 0,
    averagePerStudent: 0,
    maxEarnedBySingleStudent: 0,
    byTier: [],
    mostPopular: [],
  },
  shop: {
    publishedItems: 0,
    totalPurchased: 0,
    totalUsed: 0,
    currentlyHeldInInventories: 0,
    totalCurrencySpent: 0,
    mostPopularItems: [],
  },
  activities: {
    totalStages: 0,
    totalActivities: 0,
    totalCompletions: 0,
    averageCompletionRatePercent: 0,
    maxCompletedBySingleStudent: 0,
    stageBreakdown: [],
  },
  ranks: { totalRanks: 0, assignedStudents: 0, distribution: [] },
  lives: {
    enabled: false,
    label: null,
    maxLives: null,
    startingLives: null,
    averageLives: 0,
    studentsWithFullLives: 0,
    studentsWithZeroLives: 0,
    extraLivesPurchased: 0,
  },
};

describe('StudentManagementController gamification reports', () => {
  let controller: StudentManagementController;
  let reports: { getGroupGamificationReport: jest.Mock; renderGamificationCsv: jest.Mock; getGroupShopReport: jest.Mock; renderShopCsv: jest.Mock };
  const request = {} as Request;

  beforeEach(async () => {
    reports = {
      getGroupGamificationReport: jest.fn().mockResolvedValue({ students: [] }),
      renderGamificationCsv: jest.fn().mockReturnValue('csv'),
      getGroupShopReport: jest.fn().mockResolvedValue({ items: [] }),
      renderShopCsv: jest.fn().mockReturnValue('shop-csv'),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StudentManagementController],
      providers: [
        { provide: StudentManagementService, useValue: {} },
        { provide: StudentBadgesService, useValue: {} },
        { provide: StudentProgressService, useValue: {} },
        { provide: StageTemplateService, useValue: {} },
        { provide: ReportsService, useValue: {} },
        { provide: GroupGamificationReportService, useValue: reports },
        { provide: ReportPdfService, useValue: { render: jest.fn() } },
        {
          provide: GroupStatisticsService,
          useValue: { getComputedGroupStatistics: jest.fn().mockResolvedValue(EMPTY_STATISTICS) },
        },
        { provide: ShopStudentService, useValue: {} },
      ],
    }).compile();
    controller = module.get(StudentManagementController);
  });

  it('returns JSON by default and a ZIP for format=csv', async () => {
    reports.getGroupGamificationReport.mockResolvedValue({
      generatedAt: '2026-12-14T12:00:00.000Z',
      group: { id: 100007, name: 'Quest Group' },
      activities: [],
      students: [],
    });
    reports.getGroupShopReport.mockResolvedValue({
      generatedAt: '2026-12-14T12:00:00.000Z',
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
    });
    const response = { setHeader: jest.fn() } as unknown as Response;
    const json = await controller.getGamificationReport(100007, undefined, request, response);
    expect(json).toEqual(expect.objectContaining({ students: [] }));
    expect(json).not.toHaveProperty('statistics');
    expect(json).not.toHaveProperty('shop');
    expect(reports.getGroupGamificationReport).toHaveBeenCalledWith(request, 7);
    const setHeader = response.setHeader as jest.Mock;
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(setHeader).toHaveBeenCalledWith('Content-Type', 'application/json; charset=utf-8');
    expect(setHeader.mock.calls.some((call) => call[0] === 'Content-Disposition')).toBe(false);
    const csv = await controller.getGamificationReport(100007, GroupReportFormat.Csv, request, response);
    expect(csv).toBeInstanceOf(StreamableFile);
    expect(setHeader).toHaveBeenCalledWith('Content-Type', 'application/zip');
    expect(setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringMatching(
        /^attachment; filename="raport-grupa-quest-group-2026-12-14\.zip"; filename\*=UTF-8''raport-grupa-quest-group-2026-12-14\.zip$/,
      ),
    );
    const chunks: Buffer[] = [];
    for await (const chunk of (csv as StreamableFile).getStream()) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(ZipStore.listNames(Buffer.concat(chunks))).toEqual([
      'uczestnicy.csv',
      'zaliczenia.csv',
      'uczestnicy-podsumowanie.csv',
      'sklep.csv',
      'statystyki.csv',
    ]);
  });

  it('passes detail=1 through to the shop report', async () => {
    const response = { setHeader: jest.fn() } as unknown as Response;
    await controller.getShopReport(100007, GroupReportFormat.Json, ShopReportDetailFlag.On, request, response);
    expect(reports.getGroupShopReport).toHaveBeenCalledWith(request, 7, true);
  });

  it('returns 403 on both report endpoints when the session is a student', async () => {
    const response = { setHeader: jest.fn() } as unknown as Response;
    reports.getGroupGamificationReport.mockRejectedValue(new ForbiddenException('Not authorized'));
    reports.getGroupShopReport.mockRejectedValue(new ForbiddenException('Not authorized'));
    await expect(
      controller.getGamificationReport(100007, undefined, request, response),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      controller.getShopReport(100007, undefined, undefined, request, response),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns 404 on both report endpoints when the group is unknown', async () => {
    const response = { setHeader: jest.fn() } as unknown as Response;
    reports.getGroupGamificationReport.mockRejectedValue(new NotFoundException('Group 7 not found'));
    reports.getGroupShopReport.mockRejectedValue(new NotFoundException('Group 7 not found'));
    await expect(
      controller.getGamificationReport(100007, undefined, request, response),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      controller.getShopReport(100007, undefined, undefined, request, response),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('StudentManagementController report query pipes', () => {
  const formatMeta = { type: 'query' as const, metatype: String, data: 'format' };
  const detailMeta = { type: 'query' as const, metatype: String, data: 'detail' };
  const formatPipe = new ParseEnumPipe(GroupReportFormat, { optional: true });
  const detailPipe = new ParseEnumPipe(ShopReportDetailFlag, { optional: true });

  function transformFormat(value: string): Promise<unknown> {
    return (formatPipe as unknown as { transform: (input: string, meta: typeof formatMeta) => Promise<unknown> })
      .transform(value, formatMeta);
  }

  function transformDetail(value: string): Promise<unknown> {
    return (detailPipe as unknown as { transform: (input: string, meta: typeof detailMeta) => Promise<unknown> })
      .transform(value, detailMeta);
  }

  it('returns 400 for a bad format on both report endpoints', async () => {
    await expect(transformFormat('xlsx')).rejects.toBeInstanceOf(BadRequestException);
    await expect(transformFormat('html')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns 400 for a bad detail on the shop report', async () => {
    await expect(transformDetail('2')).rejects.toBeInstanceOf(BadRequestException);
    await expect(transformDetail('true')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts json/csv and detail 0/1', async () => {
    await expect(transformFormat('json')).resolves.toBe(GroupReportFormat.Json);
    await expect(transformFormat('csv')).resolves.toBe(GroupReportFormat.Csv);
    await expect(transformDetail('0')).resolves.toBe(ShopReportDetailFlag.Off);
    await expect(transformDetail('1')).resolves.toBe(ShopReportDetailFlag.On);
  });

  it('accepts xml and pdf and rejects a bad lang or download flag', async () => {
    await expect(transformFormat('xml')).resolves.toBe(ReportFormat.Xml);
    await expect(transformFormat('pdf')).resolves.toBe(ReportFormat.Pdf);
    const langPipe = new ParseEnumPipe(ReportLang, { optional: true });
    const downloadPipe = new ParseEnumPipe(ReportDownloadFlag, { optional: true });
    const langMeta = { type: 'query' as const, metatype: String, data: 'lang' };
    const downloadMeta = { type: 'query' as const, metatype: String, data: 'download' };
    const transformLang = (value: string) =>
      (langPipe as unknown as { transform: (input: string, meta: typeof langMeta) => Promise<unknown> })
        .transform(value, langMeta);
    const transformDownload = (value: string) =>
      (downloadPipe as unknown as { transform: (input: string, meta: typeof downloadMeta) => Promise<unknown> })
        .transform(value, downloadMeta);
    await expect(transformLang('pl')).resolves.toBe(ReportLang.Pl);
    await expect(transformLang('en')).resolves.toBe(ReportLang.En);
    await expect(transformLang('de')).rejects.toBeInstanceOf(BadRequestException);
    await expect(transformDownload('1')).resolves.toBe(ReportDownloadFlag.On);
    await expect(transformDownload('0')).rejects.toBeInstanceOf(BadRequestException);
    await expect(transformDownload('true')).rejects.toBeInstanceOf(BadRequestException);
  });
});
