/** Max length for `auth.users.email`. */
export const AUTH_USER_EMAIL_MAX_LENGTH = 255;

/** Max length for short name-like columns on `auth.users`. */
export const AUTH_USER_NAME_FIELD_MAX_LENGTH = 100;

/** Max length for `auth.users.language`. */
export const AUTH_USER_LANGUAGE_MAX_LENGTH = 10;

/** Max length for `auth.tokens.token_hmac` (hex digest storage). */
export const AUTH_TOKEN_HMAC_MAX_LENGTH = 256;

/** Max length for `auth.accounts.role`. */
export const AUTH_ACCOUNT_ROLE_MAX_LENGTH = 50;

/** Max length for `auth.organizations.name`. */
export const AUTH_ORGANIZATION_NAME_MAX_LENGTH = 255;

/** Max length for `auth.organizations.contact_email`. */
export const AUTH_ORGANIZATION_CONTACT_EMAIL_MAX_LENGTH = 255;

/** Max length for `auth.organizations.contact_phone`. */
export const AUTH_ORGANIZATION_CONTACT_PHONE_MAX_LENGTH = 64;

/** Max length for `auth.organizations.domain`. */
export const AUTH_ORGANIZATION_DOMAIN_MAX_LENGTH = 255;

/** Max length for `auth.organizations.representative_full_name`. */
export const AUTH_ORGANIZATION_REPRESENTATIVE_NAME_MAX_LENGTH = 255;

/** Max length for `auth.organizations.address_town`. */
export const AUTH_ORGANIZATION_ADDRESS_TOWN_MAX_LENGTH = 128;

/** Max length for `auth.organizations.address_street`. */
export const AUTH_ORGANIZATION_ADDRESS_STREET_MAX_LENGTH = 255;

/** Max length for `auth.organizations.address_building`. */
export const AUTH_ORGANIZATION_ADDRESS_BUILDING_MAX_LENGTH = 64;

/** Max length for `auth.organizations.address_postal_code`. */
export const AUTH_ORGANIZATION_ADDRESS_POSTAL_CODE_MAX_LENGTH = 16;

/** Max length for `auth.organizations.address_country` (ISO 3166-1 alpha-2). */
export const AUTH_ORGANIZATION_ADDRESS_COUNTRY_MAX_LENGTH = 2;

/** Max length for `education.enrollment_codes.code`. */
export const EDUCATION_ENROLLMENT_CODE_MAX_LENGTH = 10;

/** Max length for `education.group_join_tokens.token` (base64url of 32 bytes is 43). */
export const EDUCATION_GROUP_JOIN_TOKEN_MAX_LENGTH = 64;

/** Max length for `education.group_join_tokens.label`. */
export const EDUCATION_GROUP_JOIN_TOKEN_LABEL_MAX_LENGTH = 100;

/** Max length for `education.groups.name`. */
export const EDUCATION_GROUP_NAME_MAX_LENGTH = 255;

/** Max length for short varchar columns on `education.groups` (refs, currency). */
export const EDUCATION_GROUP_VARCHAR_MAX_LENGTH = 255;

/** Max length for `gamification.badges.name` / `gamification.ranks.name`. */
export const GAMIFICATION_BADGE_NAME_MAX_LENGTH = 100;

/** Max length for `gamification.badge_tiers.name`. */
export const GAMIFICATION_BADGE_TIER_NAME_MAX_LENGTH = 100;

/** Exact length for `#RRGGBB` hex colors in `gamification.badge_tiers.color`. */
export const GAMIFICATION_BADGE_TIER_COLOR_MAX_LENGTH = 7;

/** Max length for `gamification.badge_tiers.default_key`. */
export const GAMIFICATION_BADGE_TIER_DEFAULT_KEY_MAX_LENGTH = 20;

/** Max length for `gamification.enrollments.bio`. */
export const GAMIFICATION_ENROLLMENT_BIO_MAX_LENGTH = 500;

/** Max length for `gamification.item_categories.name`. */
export const GAMIFICATION_ITEM_CATEGORY_NAME_MAX_LENGTH = 100;

/** Max length for `gamification.ranks.name`. */
export const GAMIFICATION_RANK_NAME_MAX_LENGTH = 100;

/** Max length for icon reference columns on gamification tables. */
export const GAMIFICATION_ICON_MAX_LENGTH = 255;

/** Max length for `services.drive.mime_type`. */
export const SERVICES_DRIVE_MIME_TYPE_MAX_LENGTH = 64;
