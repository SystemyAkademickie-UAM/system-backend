/** Opaque token entropy before base64url encoding (32 bytes → 43 characters). */
export const JOIN_TOKEN_BYTE_LENGTH = 32;

/** Default lifetime when `ttlMinutes` is omitted: 24 hours. */
export const JOIN_TOKEN_TTL_DEFAULT_MINUTES = 1440;

/** Shortest allowed finite lifetime. */
export const JOIN_TOKEN_TTL_MIN_MINUTES = 5;

/** Longest allowed finite lifetime: 365 days. */
export const JOIN_TOKEN_TTL_MAX_MINUTES = 525600;

/** Milliseconds in one minute, used to turn `ttlMinutes` into an expiry instant. */
export const JOIN_TOKEN_MINUTE_MS = 60_000;

/** Active tokens (not revoked, not exhausted, not expired — never-expiring counts) allowed per group. */
export const JOIN_TOKEN_MAX_ACTIVE_PER_GROUP = 20;

/** Smallest accepted `maxUses`. Null means unlimited. */
export const JOIN_TOKEN_MIN_MAX_USES = 1;

/** How many times to retry when a generated token hits the unique constraint. */
export const JOIN_TOKEN_GENERATION_ATTEMPTS = 3;

/** Shortest token accepted on `GET`/`POST /api/join/:token` before any query. */
export const JOIN_TOKEN_PARAM_MIN_LENGTH = 20;

/** Longest token accepted on `GET`/`POST /api/join/:token` before any query. */
export const JOIN_TOKEN_PARAM_MAX_LENGTH = 128;

/** URL token shape. Reject anything else before querying `education.group_join_tokens`. */
export const JOIN_TOKEN_PARAM_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{${JOIN_TOKEN_PARAM_MIN_LENGTH},${JOIN_TOKEN_PARAM_MAX_LENGTH}}$`,
);
