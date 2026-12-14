import { REPORT_CSV_COMPLETED_CELL, REPORT_CSV_NOT_COMPLETED_CELL } from '../../constants/group-report-constants';
import { renderCompletionsCsv } from './completion-report-csv';
import { buildCompletionReport } from './completion-report.model';
import { REPORT_TYPE_COMPLETIONS, REPORT_TYPE_PARTICIPANT } from './report-types';

describe('completion report model', () => {
  it('locks the historical group CSV bytes, including the formula guard', () => {
    const report = buildCompletionReport({
      generatedAt: '2026-12-14T12:00:00.000Z',
      publicGroupId: 100007,
      groupName: 'Quest Group',
      scope: { type: REPORT_TYPE_COMPLETIONS },
      students: [
        { accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: 'jkowal' },
        { accountId: 102, name: 'Anna', surname: '=Nowak', nickname: '' },
      ],
      stageActivities: [
        { stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' },
        { stageId: 1, stageName: 'Stage 1', activityId: 20, activityName: 'Act 2' },
      ],
      completions: new Set(['101:10', '102:20']),
    });
    expect(report.students[0]).toMatchObject({ completed: 1, total: 2 });
    expect(renderCompletionsCsv(report)).toBe(
      '\uFEFFStudent;Stage 1 > Act 1;Stage 1 > Act 2\r\n'
      + `Kowalski Jan (jkowal);${REPORT_CSV_COMPLETED_CELL};${REPORT_CSV_NOT_COMPLETED_CELL}\r\n`
      + `'=Nowak Anna;${REPORT_CSV_NOT_COMPLETED_CELL};${REPORT_CSV_COMPLETED_CELL}\r\n`,
    );
  });

  it('locks the historical participant CSV bytes', () => {
    const built = buildCompletionReport({
      generatedAt: '2026-12-14T12:00:00.000Z',
      publicGroupId: 100007,
      groupName: 'Quest Group',
      scope: { type: REPORT_TYPE_COMPLETIONS },
      students: [{ accountId: 101, name: 'Jan', surname: 'Kowalski', nickname: '' }],
      stageActivities: [
        { stageId: 1, stageName: 'Stage 1', activityId: 10, activityName: 'Act 1' },
        { stageId: 2, stageName: 'Stage 2', activityId: 20, activityName: 'Act 2' },
      ],
      completions: new Set(['101:10']),
    });
    const student = built.students[0];
    const report = {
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
    expect(renderCompletionsCsv(report)).toBe(
      '\uFEFFStudent;Stage;Activity;Completed\r\n'
      + 'Kowalski Jan;Stage 1;Act 1;1\r\n'
      + 'Kowalski Jan;Stage 2;Act 2;0\r\n',
    );
  });

  it('builds an empty model and a student with no completions', () => {
    const empty = buildCompletionReport({
      generatedAt: '2026-12-14T12:00:00.000Z',
      publicGroupId: 100007,
      groupName: 'Empty',
      scope: { type: REPORT_TYPE_COMPLETIONS },
      students: [],
      stageActivities: [],
      completions: new Set(),
    });
    expect(empty.students).toEqual([]);
    expect(empty.activities).toEqual([]);
    expect(renderCompletionsCsv(empty)).toBe('\uFEFFStudent\r\n');

    const idle = buildCompletionReport({
      generatedAt: '2026-12-14T12:00:00.000Z',
      publicGroupId: 100007,
      groupName: 'Empty',
      scope: { type: REPORT_TYPE_COMPLETIONS },
      students: [{ accountId: 5, name: 'Ewa', surname: 'Lis', nickname: '' }],
      stageActivities: [{ stageId: 1, stageName: 'S', activityId: 9, activityName: 'A' }],
      completions: new Set(),
    });
    expect(idle.students[0]).toMatchObject({
      completed: 0,
      total: 1,
      activities: [{ activityId: 9, status: 'not_completed' }],
    });
  });
});
