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

/** Response headers a cross-origin page is allowed to read. */
export const CORS_EXPOSED_HEADERS = ['Content-Disposition'] as const;

export const CORS_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

/**
 * CORS options for `enableCors`. `exposedHeaders` lets the browser read the report file name.
 */
export function buildCorsOptions(env: NodeJS.ProcessEnv = process.env): {
  origin: string[];
  credentials: true;
  methods: string[];
  exposedHeaders: string[];
} {
  return {
    origin: readConfiguredCorsOrigins(env),
    credentials: true,
    methods: [...CORS_METHODS],
    exposedHeaders: [...CORS_EXPOSED_HEADERS],
  };
}

/**
 * Origins allowed by CORS: `CORS_ORIGIN` when set, otherwise {@link DEFAULT_CORS_ORIGINS}.
 */
export function readConfiguredCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const corsOriginEnv = env.CORS_ORIGIN;
  if (corsOriginEnv !== undefined && corsOriginEnv.trim() !== '') {
    return corsOriginEnv.split(',').map((origin) => origin.trim()).filter((origin) => origin !== '');
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGIN is required in production');
  }
  return [...DEFAULT_CORS_ORIGINS];
}
