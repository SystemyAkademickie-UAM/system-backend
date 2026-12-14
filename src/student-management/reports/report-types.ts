/** Whole-group gamification report (`GET …/reports/gamification`). */
export const REPORT_TYPE_GAMIFICATION = 'gamification' as const;

/** Shop report (`GET …/reports/shop`). */
export const REPORT_TYPE_SHOP = 'shop' as const;

/** Group completions matrix (`GET …/reports/group`). */
export const REPORT_TYPE_COMPLETIONS = 'completions' as const;

/** One stage of the completions matrix (`GET …/reports/stage/:stageId`). */
export const REPORT_TYPE_STAGE = 'stage' as const;

/** One participant (`GET …/reports/student/:accountId`). */
export const REPORT_TYPE_PARTICIPANT = 'participant' as const;

/** The five report kinds served by the existing group report URLs. */
export type ReportType =
  | typeof REPORT_TYPE_GAMIFICATION
  | typeof REPORT_TYPE_SHOP
  | typeof REPORT_TYPE_COMPLETIONS
  | typeof REPORT_TYPE_STAGE
  | typeof REPORT_TYPE_PARTICIPANT;

/** Scope discriminator of the completions, stage, and participant models. */
export type CompletionScopeType =
  | typeof REPORT_TYPE_COMPLETIONS
  | typeof REPORT_TYPE_STAGE
  | typeof REPORT_TYPE_PARTICIPANT;
