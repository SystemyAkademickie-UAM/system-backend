import { COMPLETION_REPORT_SCHEMA_VERSION } from '../../constants/group-report-constants';
import { buildCompletionReport } from './completion-report.model';
import type { CompletionMatrixReport } from './completion-report.types';
import { REPORT_TYPE_COMPLETIONS, REPORT_TYPE_PARTICIPANT, REPORT_TYPE_STAGE } from './report-types';

const ROOT_KEYS = ['schemaVersion', 'generatedAt', 'group', 'scope', 'activities', 'students'] as const;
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

  it('freezes the participant scope and keeps a single student', () => {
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
    };
    expectKeys(report, { scopeKeys: ['type', 'participant'] });
    expect(keysOf(report.scope.participant ?? {})).toEqual(sorted(PARTICIPANT_KEYS));
    expect(report.students).toHaveLength(1);
  });
});

function expectKeys(report: CompletionMatrixReport, options: { scopeKeys: string[] }): void {
  expect(keysOf(report)).toEqual(sorted(ROOT_KEYS));
  expect(keysOf(report.group)).toEqual(sorted(GROUP_KEYS));
  expect(keysOf(report.scope)).toEqual(sorted(options.scopeKeys));
  expect(keysOf(report.activities[0])).toEqual(sorted(ACTIVITY_KEYS));
  expect(keysOf(report.students[0])).toEqual(sorted(STUDENT_KEYS));
  expect(keysOf(report.students[0].activities[0])).toEqual(sorted(STUDENT_ACTIVITY_KEYS));
}
