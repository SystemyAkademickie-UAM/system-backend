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
