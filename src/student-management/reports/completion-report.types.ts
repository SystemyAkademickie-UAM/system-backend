import type { COMPLETION_REPORT_SCHEMA_VERSION } from '../../constants/group-report-constants';
import type { GroupReportActivityStatus } from '../group-gamification-report.types';
import type { CompletionScopeType } from './report-types';

/** One activity column of a completions, stage, or participant report. */
export interface CompletionReportActivity {
  readonly id: number;
  readonly stageId: number;
  readonly stageName: string;
  readonly name: string;
}

/** One student's result for one activity. No reward or timestamp: the queries do not load them. */
export interface CompletionReportStudentActivity {
  readonly activityId: number;
  readonly status: GroupReportActivityStatus;
}

/** One student row. `completed` / `total` count the activities in this report's scope. */
export interface CompletionReportStudent {
  readonly accountId: number;
  readonly name: string;
  readonly surname: string;
  readonly nickname: string;
  readonly completed: number;
  readonly total: number;
  readonly activities: readonly CompletionReportStudentActivity[];
}

/** Stage named in a stage-scoped report. */
export interface CompletionReportStageRef {
  readonly id: number;
  readonly name: string;
}

/** Participant named in a participant-scoped report. */
export interface CompletionReportParticipantRef {
  readonly accountId: number;
  readonly name: string;
  readonly surname: string;
  readonly nickname: string;
}

/** Rank shown in the participant summary. `null` means the student has no rank. */
export interface ParticipantReportRank {
  readonly id: number;
  readonly name: string;
}

/** Badge listed in the participant summary. Secret names stay unmasked. */
export interface ParticipantReportBadge {
  readonly id: number;
  readonly name: string;
  readonly isSecret: boolean;
}

/**
 * Labeled summary for a participant report (JSON/XML/CSV/PDF share this object).
 * Completions and stage reports omit it.
 */
export interface ParticipantReportSummary {
  readonly rank: ParticipantReportRank | null;
  readonly balance: number;
  readonly earned: number;
  readonly activities: {
    readonly completed: number;
    readonly total: number;
    readonly percent: number;
  };
  readonly badges: readonly ParticipantReportBadge[];
  readonly items: {
    readonly owned: number;
    readonly purchased: number;
    readonly used: number;
  };
}

/**
 * JSON model for group completions, one stage, or one participant.
 * `group.id` is the public group id. `schemaVersion` is allowed on these new models only.
 */
export interface CompletionMatrixReport {
  readonly schemaVersion: typeof COMPLETION_REPORT_SCHEMA_VERSION;
  readonly generatedAt: string;
  readonly group: {
    readonly id: number;
    readonly name: string;
  };
  readonly scope: {
    readonly type: CompletionScopeType;
    readonly stage?: CompletionReportStageRef;
    readonly participant?: CompletionReportParticipantRef;
  };
  readonly activities: readonly CompletionReportActivity[];
  readonly students: readonly CompletionReportStudent[];
  readonly summary?: ParticipantReportSummary;
}
