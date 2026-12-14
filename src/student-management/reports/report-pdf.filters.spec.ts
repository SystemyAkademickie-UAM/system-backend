import { BadRequestException } from '@nestjs/common';

import type { GroupGamificationReport, GroupReportStudent } from '../group-gamification-report.types';
import {
  completionPercent,
  filterGamificationStudents,
  parseGamificationPdfFilters,
} from './report-pdf.filters';

/**
 * Same cases as `filterStudents` in the report page (`groupReportModel.js`).
 * Hidden activities stay in the incomplete check. A stage id does not drop students on its own.
 * Unknown rank and stage ids are HTTP 400 here; the page simply shows an empty list.
 */
describe('gamification PDF filters', () => {
  const report = sampleReport();

  it('matches the report page for search, rank, stage, and incomplete', () => {
    expect(names(report, {})).toEqual(['Żaneta', 'Jan']);
    expect(names(report, { q: 'lekawska' })).toEqual(['Żaneta']);
    expect(names(report, { q: 'ZANETA' })).toEqual(['Żaneta']);
    expect(names(report, { q: 'zaneta@example.test' })).toEqual(['Żaneta']);
    expect(names(report, { rankId: '3' })).toEqual(['Żaneta']);
    expect(names(report, { rankId: 'none' })).toEqual(['Jan']);
    expect(names(report, { onlyIncomplete: '1' })).toEqual(['Żaneta']);
    expect(names(report, { onlyIncomplete: '0' })).toEqual(['Żaneta', 'Jan']);
    expect(names(report, { stageId: '20', onlyIncomplete: '1' })).toEqual(['Żaneta']);
    expect(names(report, { stageId: '10', onlyIncomplete: '1' })).toEqual(['Jan']);
    expect(names(report, { stageId: '10' })).toEqual(['Żaneta', 'Jan']);
  });

  it('rejects an unknown rank, an unknown stage, and a bad incomplete flag', () => {
    expect(() => parseGamificationPdfFilters(report, { rankId: '99' })).toThrow(BadRequestException);
    expect(() => parseGamificationPdfFilters(report, { rankId: 'nope' })).toThrow(BadRequestException);
    expect(() => parseGamificationPdfFilters(report, { stageId: '99' })).toThrow(BadRequestException);
    expect(() => parseGamificationPdfFilters(report, { stageId: 'x' })).toThrow(BadRequestException);
    expect(() => parseGamificationPdfFilters(report, { onlyIncomplete: '2' })).toThrow(BadRequestException);
  });

  it('rounds completion the same way as the report page', () => {
    expect(completionPercent(1, 2)).toBe(50);
    expect(completionPercent(0, 0)).toBe(0);
    expect(completionPercent(3, 2)).toBe(100);
  });
});

function names(report: GroupGamificationReport, input: Parameters<typeof parseGamificationPdfFilters>[1]): string[] {
  const filters = parseGamificationPdfFilters(report, input);
  return filterGamificationStudents(report, filters).map((student) => student.name);
}

function sampleReport(): GroupGamificationReport {
  return {
    generatedAt: '2026-12-14T10:00:00.000Z',
    group: {
      id: 100007,
      name: 'Grupa',
      currency: 'Marchewki',
      currencyEmoji: '⭐',
      livesEnabled: false,
      livesLabel: 'Życia',
    },
    activities: [
      { id: 1, stageId: 10, stageName: 'Wstęp', name: 'Start', reward: 5, isVisible: true },
      { id: 2, stageId: 20, stageName: 'Dalej', name: 'Koniec', reward: 5, isVisible: true },
      { id: 3, stageId: 10, stageName: 'Wstęp', name: 'Ukryta', reward: 1, isVisible: false },
    ],
    students: [
      person({
        name: 'Żaneta',
        surname: 'Łękawska-Śródka',
        nickname: 'Ż',
        email: 'zaneta@example.test',
        rank: { id: 3, name: 'Adept', requiredPoints: 10 },
        activities: {
          completed: 2,
          total: 3,
          items: [
            { activityId: 1, status: 'completed', completedAt: null, reward: 5 },
            { activityId: 2, status: 'not_completed', completedAt: null, reward: 0 },
            { activityId: 3, status: 'completed', completedAt: null, reward: 1 },
          ],
        },
      }),
      person({
        name: 'Jan',
        surname: 'Kowalski',
        nickname: 'j',
        email: 'jan@example.test',
        rank: null,
        activities: {
          completed: 3,
          total: 3,
          items: [
            { activityId: 1, status: 'completed', completedAt: null, reward: 5 },
            { activityId: 2, status: 'completed', completedAt: null, reward: 5 },
            { activityId: 3, status: 'not_completed', completedAt: null, reward: 0 },
          ],
        },
      }),
    ],
  };
}

function person(overrides: Partial<GroupReportStudent> & Pick<GroupReportStudent, 'name' | 'surname'>): GroupReportStudent {
  return {
    accountId: 1,
    nickname: '',
    email: '',
    rank: null,
    autoRank: true,
    currency: 0,
    totalEarned: 0,
    lives: 0,
    livesLost: 0,
    activities: { completed: 0, total: 0, items: [] },
    badges: [],
    items: { owned: [], purchased: [], usedHistory: [], purchasedCount: 0, usedCount: 0 },
    ...overrides,
  };
}
