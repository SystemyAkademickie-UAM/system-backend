import { COMPLETION_REPORT_SCHEMA_VERSION } from '../../constants/group-report-constants';
import { buildCompletionReport } from './completion-report.model';
import type { CompletionMatrixReport } from './completion-report.types';
import { emptyParticipantSummary } from './participant-report-summary';
import { REPORT_TYPE_COMPLETIONS, REPORT_TYPE_PARTICIPANT, REPORT_TYPE_STAGE } from './report-types';

const ROOT_KEYS = ['schemaVersion', 'generatedAt', 'group', 'scope', 'activities', 'students'] as const;
const PARTICIPANT_ROOT_KEYS = [...ROOT_KEYS, 'summary'] as const;
const SUMMARY_KEYS = ['rank', 'balance', 'earned', 'activities', 'badges', 'items'] as const;
const SUMMARY_ACTIVITY_KEYS = ['completed', 'total', 'percent'] as const;
const SUMMARY_ITEM_KEYS = ['owned', 'purchased', 'used'] as const;
const SUMMARY_RANK_KEYS = ['id', 'name'] as const;
const SUMMARY_BADGE_KEYS = ['id', 'name', 'isSecret'] as const;
const GROUP_KEYS = ['id', 'name'] as const;
const ACTIVITY_KEYS = ['id', 'stageId', 'stageName', 'name'] as const;
const STUDENT_KEYS = ['accountId', 'name', 'surname', 'nickname', 'completed', 'total', 'activities'] as const;
const STUDENT_ACTIVITY_KEYS = ['activityId', 'status'] as const;
const STAGE_KEYS = ['id', 'name'] as const;
const PARTICIPANT_KEYS = ['accountId', 'name', 'surname', 'nickname'] as const;

function keysOf(value: object): string[] {
  return Object.keys(value).sort();
}

function sorted(keys: readonly string[]): string[] {
  return [...keys].sort();
}

describe('Completion report JSON contract', () => {
  const base = buildCompletionReport({
    generatedAt: '2026-12-14T12:00:00.000Z',
    publicGroupId: 100007,
    groupName: 'Quest Group',
    scope: { type: REPORT_TYPE_COMPLETIONS },
    students: [{ accountId: 11, name: 'Jan', surname: 'Kowalski', nickname: 'jkowal' }],
    stageActivities: [{ stageId: 2, stageName: 'Intro', activityId: 10, activityName: 'Walk' }],
    completions: new Set(['11:10']),
  });

  it('freezes the completions model key sets', () => {
    expect(base.schemaVersion).toBe(COMPLETION_REPORT_SCHEMA_VERSION);
    expectKeys(base, { scopeKeys: ['type'] });
  });

  it('freezes the stage scope', () => {
    const report: CompletionMatrixReport = {
      ...base,
      scope: { type: REPORT_TYPE_STAGE, stage: { id: 2, name: 'Intro' } },
    };
    expectKeys(report, { scopeKeys: ['type', 'stage'] });
    expect(keysOf(report.scope.stage ?? {})).toEqual(sorted(STAGE_KEYS));
  });

  it('freezes the participant scope, summary and a single student', () => {
    const student = base.students[0];
    const report: CompletionMatrixReport = {
      ...base,
      scope: {
        type: REPORT_TYPE_PARTICIPANT,
        participant: {
          accountId: student.accountId,
          name: student.name,
          surname: student.surname,
          nickname: student.nickname,
        },
      },
      summary: {
        rank: { id: 3, name: 'Adventurer' },
        balance: 20,
        earned: 40,
        activities: { completed: 1, total: 1, percent: 100 },
        badges: [{ id: 9, name: 'Star', isSecret: true }],
        items: { owned: 2, purchased: 1, used: 0 },
      },
    };
    expectKeys(report, { scopeKeys: ['type', 'participant'], rootKeys: PARTICIPANT_ROOT_KEYS });
    expect(keysOf(report.scope.participant ?? {})).toEqual(sorted(PARTICIPANT_KEYS));
    expect(report.students).toHaveLength(1);
    expect(keysOf(report.summary ?? {})).toEqual(sorted(SUMMARY_KEYS));
    expect(keysOf(report.summary?.rank ?? {})).toEqual(sorted(SUMMARY_RANK_KEYS));
    expect(keysOf(report.summary?.activities ?? {})).toEqual(sorted(SUMMARY_ACTIVITY_KEYS));
    expect(keysOf(report.summary?.items ?? {})).toEqual(sorted(SUMMARY_ITEM_KEYS));
    expect(keysOf(report.summary?.badges[0] ?? {})).toEqual(sorted(SUMMARY_BADGE_KEYS));
    expect(keysOf(emptyParticipantSummary(0, 0))).toEqual(sorted(SUMMARY_KEYS));
  });
});

function expectKeys(
  report: CompletionMatrixReport,
  options: { scopeKeys: string[]; rootKeys?: readonly string[] },
): void {
  expect(keysOf(report)).toEqual(sorted(options.rootKeys ?? ROOT_KEYS));
  expect(keysOf(report.group)).toEqual(sorted(GROUP_KEYS));
  expect(keysOf(report.scope)).toEqual(sorted(options.scopeKeys));
  expect(keysOf(report.activities[0])).toEqual(sorted(ACTIVITY_KEYS));
  expect(keysOf(report.students[0])).toEqual(sorted(STUDENT_KEYS));
  expect(keysOf(report.students[0].activities[0])).toEqual(sorted(STUDENT_ACTIVITY_KEYS));
}
