/** Lives used when a student has no stats row and the group has no starting lives. */
export const GROUP_REPORT_DEFAULT_STARTING_LIVES = 3;

/** Joins badge names in the wide gamification CSV. */
export const GROUP_REPORT_BADGE_SEPARATOR = ' | ';

/** Separates a stage name from an activity name in CSV headers. */
export const GROUP_REPORT_ACTIVITY_HEADER_SEPARATOR = ' > ';

/** Suffix for purchase-count columns in the wide gamification CSV. */
export const GROUP_REPORT_PURCHASED_COLUMN_SUFFIX = ' (kupione)';

/** Suffix for use-count columns in the wide gamification CSV. */
export const GROUP_REPORT_USED_COLUMN_SUFFIX = ' (użyte)';

/** Leading columns of the wide gamification CSV, one row per student. */
export const GROUP_GAMIFICATION_CSV_LEADING_HEADERS = [
  'Student',
  'Nickname',
  'Rank',
  'Currency',
  'TotalEarned',
  'Lives',
] as const;

/** Column that counts completed activities for one student. */
export const GROUP_GAMIFICATION_CSV_ACTIVITIES_DONE = 'ActivitiesDone';

/** Column that lists earned badge names. */
export const GROUP_GAMIFICATION_CSV_BADGES = 'Badges';

/** Columns of the shop item summary CSV. */
export const GROUP_SHOP_CSV_HEADERS = [
  'ItemId',
  'Name',
  'Categories',
  'IsExtraLife',
  'IsPublished',
  'Listed',
  'BasePrice',
  'MinPrice',
  'StockQuantity',
  'PerStudentLimit',
  'PurchasedCount',
  'UsedCount',
  'OwnedNow',
  'Revenue',
  'Buyers',
  'LastPurchaseAt',
] as const;

/** Columns of the shop purchase log CSV. */
export const GROUP_SHOP_PURCHASE_CSV_HEADERS = [
  'At',
  'AccountId',
  'Student',
  'ItemId',
  'ItemName',
  'Price',
] as const;

/** Message thrown by group authorization when the group row is missing. */
export const GROUP_AUTHORIZATION_MISSING_GROUP_MESSAGE = 'Group not found';

/** `schemaVersion` of the completions, stage, and participant JSON models. */
export const COMPLETION_REPORT_SCHEMA_VERSION = 1;

/** Spaces used when a report is pretty-printed (JSON download and XML). */
export const REPORT_PRETTY_INDENT_SPACES = 2;

/** Activity status stored on completion-matrix models and the gamification report. */
export const REPORT_ACTIVITY_STATUS_COMPLETED = 'completed' as const;

/** Activity status stored when the backlog has no row for that student and activity. */
export const REPORT_ACTIVITY_STATUS_NOT_COMPLETED = 'not_completed' as const;

/** CSV cell for a completed activity. Column headers stay in English. */
export const REPORT_CSV_COMPLETED_CELL = '1';

/** CSV cell for an activity that is not completed. */
export const REPORT_CSV_NOT_COMPLETED_CELL = '0';

/** First column of the group and stage completion CSVs. */
export const COMPLETION_MATRIX_CSV_STUDENT_HEADER = 'Student';

/** Columns of the participant completion CSV. */
export const PARTICIPANT_CSV_HEADERS = ['Student', 'Stage', 'Activity', 'Completed'] as const;

export const REPORT_CONTENT_TYPE_CSV = 'text/csv; charset=utf-8';

export const REPORT_CONTENT_TYPE_JSON = 'application/json; charset=utf-8';

export const REPORT_CONTENT_TYPE_XML = 'application/xml; charset=utf-8';

/** Thrown until the PDF renderer is wired. HTTP 501. */
export const REPORT_PDF_NOT_IMPLEMENTED_MESSAGE = 'PDF reports are not implemented yet';

/** Basename of the legacy group-completions download, without extension. */
export const LEGACY_COMPLETIONS_REPORT_BASENAME = 'report-group';

/** Basename of the legacy stage download, without extension. */
export const LEGACY_STAGE_REPORT_BASENAME = 'report-stage';

/** Basename of the legacy participant download, without extension. */
export const LEGACY_PARTICIPANT_REPORT_BASENAME = 'report-student';

/** Prefix of the legacy gamification download; the public group id follows. */
export const LEGACY_GAMIFICATION_REPORT_PREFIX = 'report-gamification-';

/** Prefix of the legacy shop download; the public group id follows. */
export const LEGACY_SHOP_REPORT_PREFIX = 'report-shop-';

export const REPORT_XML_PROLOG = '<?xml version="1.0" encoding="UTF-8"?>';

export const REPORT_XML_NIL_ATTRIBUTE = 'nil';

export const REPORT_XML_NIL_TRUE = 'true';

/** XML 1.0 characters that are allowed inside the C0 control range. */
export const XML_CHAR_TAB = 0x09;

export const XML_CHAR_LF = 0x0a;

export const XML_CHAR_CR = 0x0d;

export const XML_CHAR_CONTROL_MAX = 0x1f;

export const XML_HIGH_SURROGATE_MIN = 0xd800;

export const XML_HIGH_SURROGATE_MAX = 0xdbff;

export const XML_LOW_SURROGATE_MIN = 0xdc00;

export const XML_LOW_SURROGATE_MAX = 0xdfff;

export const XML_EXCLUDED_FFFE = 0xfffe;

export const XML_EXCLUDED_FFFF = 0xffff;
