/**
 * Public UI origin (must match the browser `Origin` header exactly — no path, no trailing slash).
 */
export const PUBLIC_APP_ORIGIN = 'https://maq.projektstudencki.pl';

/** Host the supervising-person statistics screen treats as the expected public domain. */
export const WMI_PUBLIC_HOST = 'maq.wmi.amu.edu.pl';

/** Used when `CORS_ORIGIN` is not set. */
export const DEFAULT_CORS_ORIGINS: readonly string[] = [
  `https://${WMI_PUBLIC_HOST}`,
  PUBLIC_APP_ORIGIN,
  'http://maq.projektstudencki.pl',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

/**
 * Origins allowed by CORS: `CORS_ORIGIN` when set, otherwise {@link DEFAULT_CORS_ORIGINS}.
 */
export function readConfiguredCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const corsOriginEnv = env.CORS_ORIGIN;
  if (corsOriginEnv !== undefined && corsOriginEnv.trim() !== '') {
    return corsOriginEnv.split(',').map((origin) => origin.trim()).filter((origin) => origin !== '');
  }
  return [...DEFAULT_CORS_ORIGINS];
}
