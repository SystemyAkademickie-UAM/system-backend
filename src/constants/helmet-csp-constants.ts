/** CSP source matching the serving origin. */
export const CSP_SRC_SELF = "'self'";

/** Inline scripts/styles. Allowed only for Swagger UI when it is enabled. */
export const CSP_SRC_UNSAFE_INLINE = "'unsafe-inline'";

/** HTTPS origins for stylesheets (Swagger UI). */
export const CSP_SRC_HTTPS = 'https:';

/** `data:` URLs for images (inline avatars, Swagger). */
export const CSP_SRC_DATA = 'data:';

/**
 * Helmet CSP directives. `unsafe-inline` for scripts only on `/api/docs` while Swagger is on.
 */
export function buildHelmetCspDirectives(allowInlineScripts: boolean): {
  defaultSrc: string[];
  scriptSrc: string[];
  styleSrc: string[];
  imgSrc: string[];
  connectSrc: string[];
} {
  return {
    defaultSrc: [CSP_SRC_SELF],
    scriptSrc: allowInlineScripts ? [CSP_SRC_SELF, CSP_SRC_UNSAFE_INLINE] : [CSP_SRC_SELF],
    styleSrc: [CSP_SRC_SELF, CSP_SRC_UNSAFE_INLINE, CSP_SRC_HTTPS],
    imgSrc: [CSP_SRC_SELF, CSP_SRC_DATA, CSP_SRC_HTTPS],
    connectSrc: [CSP_SRC_SELF],
  };
}
