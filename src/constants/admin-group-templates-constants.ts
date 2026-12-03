/** Base controller route for admin group template gallery management (relative to `/api`). */
export const ADMIN_GROUP_TEMPLATES_ROUTE = 'admin/group-templates';

/** Swagger tag grouping admin group template gallery endpoints. */
export const ADMIN_GROUP_TEMPLATES_SWAGGER_TAG = 'Admin group templates';

/** Default page size for admin group template gallery listings. */
export const ADMIN_GROUP_TEMPLATES_LIMIT_DEFAULT = 20;

/** Minimum allowed page size for admin group template gallery listings. */
export const ADMIN_GROUP_TEMPLATES_LIMIT_MIN = 1;

/** Maximum allowed page size for admin group template gallery listings. */
export const ADMIN_GROUP_TEMPLATES_LIMIT_MAX = 100;

/** Minimum allowed pagination offset for admin group template gallery listings. */
export const ADMIN_GROUP_TEMPLATES_OFFSET_MIN = 0;

/** Minimum allowed organization id in query filters. */
export const ADMIN_GROUP_TEMPLATES_ORG_ID_MIN = 1;

/** Minimum trimmed character length for a template name. */
export const ADMIN_GROUP_TEMPLATE_NAME_MIN_LENGTH = 1;

/** Maximum character length for a template name. */
export const ADMIN_GROUP_TEMPLATE_NAME_MAX_LENGTH = 255;

/** Maximum character length for a template description. */
export const ADMIN_GROUP_TEMPLATE_DESCRIPTION_MAX_LENGTH = 5000;

/** Maximum character length for a gallery search query. */
export const ADMIN_GROUP_TEMPLATE_SEARCH_MAX_LENGTH = 200;

/** Default retention window in days when template auto-deletion is enabled. */
export const ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_DEFAULT = 30;

/** Minimum allowed retention window in days for template auto-deletion. */
export const ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MIN = 1;

/** Maximum allowed retention window in days for template auto-deletion. */
export const ADMIN_GROUP_TEMPLATE_RETENTION_DAYS_MAX = 3650;

/** Milliseconds in one calendar day (24 hours). */
export const MILLISECONDS_PER_DAY = 86_400_000;

