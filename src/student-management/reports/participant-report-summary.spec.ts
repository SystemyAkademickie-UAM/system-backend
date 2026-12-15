import type { GroupReportStudent } from '../group-gamification-report.types';
import {
  emptyParticipantSummary,
  formatParticipantActivityCounts,
  formatParticipantItemCounts,
  participantSummaryFromGamification,
} from './participant-report-summary';

function student(overrides: Partial<GroupReportStudent> = {}): GroupReportStudent {
  return {
    accountId: 11,
    name: 'Jan',
    surname: 'Kowalski',
    nickname: 'jkowal',
    email: 'jan@example.test',
    rank: { id: 3, name: 'Adventurer', requiredPoints: 10 },
    autoRank: true,
    currency: 20,
    totalEarned: 40,
    lives: 2,
    livesLost: 0,
    activities: { completed: 9, total: 9, items: [] },
    badges: [
      { id: 9, name: 'Star', rarity: 'rare', isSecret: true },
      { id: 8, name: 'Walker', rarity: 'common', isSecret: false },
    ],
    items: {
      owned: [{ itemId: 4, name: 'Potion', quantity: 2 }],
      purchased: [],
      usedHistory: [],
      purchasedCount: 1,
      usedCount: 3,
    },
    ...overrides,
  };
}

describe('participantReportSummary', () => {
  it('copies rank, balance, earned, badges and item counts from the gamification row', () => {
    const summary = participantSummaryFromGamification(student(), 1, 2);
    expect(summary).toEqual({
      rank: { id: 3, name: 'Adventurer' },
      balance: 20,
      earned: 40,
      activities: { completed: 1, total: 2, percent: 50 },
      badges: [
        { id: 9, name: 'Star', isSecret: true },
        { id: 8, name: 'Walker', isSecret: false },
      ],
      items: { owned: 2, purchased: 1, used: 3 },
    });
  });

  it('keeps activity counts from the completion model, not the gamification totals', () => {
    const summary = participantSummaryFromGamification(student(), 0, 0);
    expect(summary.activities).toEqual({ completed: 0, total: 0, percent: 0 });
    expect(formatParticipantActivityCounts(summary)).toBe('0/0 (0%)');
    expect(formatParticipantItemCounts(summary)).toBe('2/1/3');
  });

  it('zeros a missing student and a null rank', () => {
    expect(participantSummaryFromGamification(undefined, 0, 4)).toEqual(emptyParticipantSummary(0, 4));
    expect(participantSummaryFromGamification(student({ rank: null }), 0, 1).rank).toBeNull();
  });
});
