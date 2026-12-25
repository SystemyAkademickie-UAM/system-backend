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

/** Purchase-count suffix by report language. */
export const GROUP_REPORT_PURCHASED_COLUMN_SUFFIX_BY_LANG = {
  pl: ' (kupione)',
  en: ' (purchased)',
} as const;

/** Use-count suffix by report language. */
export const GROUP_REPORT_USED_COLUMN_SUFFIX_BY_LANG = {
  pl: ' (użyte)',
  en: ' (used)',
} as const;

/** Leading columns of the wide gamification CSV, one row per student. */
export const GROUP_GAMIFICATION_CSV_LEADING_HEADERS = [
  'Student',
  'Nickname',
  'Rank',
  'Currency',
  'TotalEarned',
  'Lives',
] as const;

/** Leading columns of the wide gamification CSV by language. */
export const GROUP_GAMIFICATION_CSV_LEADING_HEADERS_BY_LANG = {
  pl: ['Uczestnik', 'Pseudonim', 'Ranga', 'Waluta', 'Łącznie zdobyte', 'Życia'],
  en: ['Student', 'Nickname', 'Rank', 'Currency', 'TotalEarned', 'Lives'],
} as const;

/** Column that counts completed activities for one student. */
export const GROUP_GAMIFICATION_CSV_ACTIVITIES_DONE = 'ActivitiesDone';

export const GROUP_GAMIFICATION_CSV_ACTIVITIES_DONE_BY_LANG = {
  pl: 'Zaliczone aktywności',
  en: 'ActivitiesDone',
} as const;

/** Column that lists earned badge names. */
export const GROUP_GAMIFICATION_CSV_BADGES = 'Badges';

export const GROUP_GAMIFICATION_CSV_BADGES_BY_LANG = {
  pl: 'Odznaki',
  en: 'Badges',
} as const;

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

/** English labels for the participant summary block (CSV is not translated). */
export const PARTICIPANT_CSV_SUMMARY_RANK = 'Rank';
export const PARTICIPANT_CSV_SUMMARY_BALANCE = 'Balance';
export const PARTICIPANT_CSV_SUMMARY_EARNED = 'Earned';
export const PARTICIPANT_CSV_SUMMARY_ACTIVITIES = 'Activities';
export const PARTICIPANT_CSV_SUMMARY_BADGES = 'Badges';
export const PARTICIPANT_CSV_SUMMARY_ITEMS_OWNED = 'Items owned';
export const PARTICIPANT_CSV_SUMMARY_ITEMS_PURCHASED = 'Items purchased';
export const PARTICIPANT_CSV_SUMMARY_ITEMS_USED = 'Items used';
export const PARTICIPANT_CSV_SUMMARY_NONE = 'none';
export const PARTICIPANT_CSV_SECRET_BADGE_SUFFIX = ' (secret)';

export const REPORT_CONTENT_TYPE_CSV = 'text/csv; charset=utf-8';

export const REPORT_CONTENT_TYPE_JSON = 'application/json; charset=utf-8';

export const REPORT_CONTENT_TYPE_XML = 'application/xml; charset=utf-8';

export const REPORT_CONTENT_TYPE_PDF = 'application/pdf';

export const REPORT_CONTENT_TYPE_ZIP = 'application/zip';

/** Files inside the gamification CSV ZIP. */
export const GAMIFICATION_ZIP_ENTRY_COUNT = 5;

export const GAMIFICATION_ZIP_ENTRY_NAMES = {
  pl: {
    participants: 'uczestnicy.csv',
    completions: 'zaliczenia.csv',
    summary: 'uczestnicy-podsumowanie.csv',
    shop: 'sklep.csv',
    statistics: 'statystyki.csv',
  },
  en: {
    participants: 'participants.csv',
    completions: 'completions.csv',
    summary: 'participants-summary.csv',
    shop: 'shop.csv',
    statistics: 'statistics.csv',
  },
} as const;

export const STATISTICS_CSV_HEADERS_BY_LANG = {
  pl: ['Sekcja', 'Wskaźnik', 'Wartość'],
  en: ['Section', 'Metric', 'Value'],
} as const;

export const PARTICIPANT_SUMMARY_CSV_HEADERS_BY_LANG = {
  pl: [
    'Uczestnik',
    'Pseudonim',
    'Ranga',
    'Saldo',
    'Zdobyte',
    'Zaliczone',
    'Razem',
    'Procent',
    'Odznaki',
    'Przedmioty posiadane',
    'Przedmioty kupione',
    'Przedmioty użyte',
  ],
  en: [
    'Student',
    'Nickname',
    'Rank',
    'Balance',
    'Earned',
    'ActivitiesCompleted',
    'ActivitiesTotal',
    'Percent',
    'Badges',
    'ItemsOwned',
    'ItemsPurchased',
    'ItemsUsed',
  ],
} as const;

export const COMPLETION_MATRIX_CSV_STUDENT_HEADER_BY_LANG = {
  pl: 'Uczestnik',
  en: 'Student',
} as const;

export const GROUP_SHOP_CSV_HEADERS_BY_LANG = {
  pl: [
    'IdPrzedmiotu',
    'Nazwa',
    'Kategorie',
    'Extrażycie',
    'Opublikowany',
    'Wystawiony',
    'CenaBazowa',
    'CenaMin',
    'Stan',
    'LimitNaUczestnika',
    'Kupione',
    'Użyte',
    'Posiadane',
    'Przychód',
    'Kupujący',
    'OstatniZakup',
  ],
  en: [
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
  ],
} as const;

export const ZIP_EXTENSION = 'zip';

/** Hard cap for a PDF. Larger reports return HTTP 413. */
export const REPORT_PDF_MAX_STUDENTS = 2000;

/** Shown when a PDF would include more than {@link REPORT_PDF_MAX_STUDENTS} students. */
export const REPORT_PDF_TOO_MANY_STUDENTS_MESSAGE =
  'This report has too many participants to render as a PDF. The maximum is 2000.';

/** Activity columns in one completion-matrix block. The participant column is extra. */
export const REPORT_PDF_MATRIX_COLUMN_LIMIT = 14;

/** Cell text longer than this is cut and marked with an ellipsis. */
export const REPORT_PDF_CELL_MAX_CHARS = 200;

/** About 12 mm, in PDF points. */
export const REPORT_PDF_MARGIN_PT = 34;

export const REPORT_PDF_BASE_FONT_SIZE = 8;

export const REPORT_PDF_TABLE_FONT_SIZE = 7.5;

export const REPORT_PDF_TITLE_FONT_SIZE = 16;

/** `rankId=none` matches participants who have no rank. Same sentinel as the report page. */
export const REPORT_PDF_NO_RANK = 'none';

export const REPORT_PERCENT_MAX = 100;

/** Thrown until the PDF renderer is wired. HTTP 501. */
export const REPORT_PDF_NOT_IMPLEMENTED_MESSAGE = 'PDF reports are not implemented yet';

/** IANA zone used for the report date in file names and PDF headers. */
export const REPORT_TIME_ZONE = 'Europe/Warsaw';

/** Maximum length of one slug segment in a report file name. */
export const REPORT_SLUG_MAX_LENGTH = 40;

/** Maximum length of the whole report file name, including the extension. */
export const REPORT_FILENAME_MAX_LENGTH = 120;

/** Sent on every report response so browsers do not reuse a download. */
export const REPORT_CACHE_CONTROL = 'no-store';

/** Value of `X-Content-Type-Options` on every report response. */
export const REPORT_NOSNIFF = 'nosniff';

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
