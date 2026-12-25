import { buildCorsOptions, CORS_EXPOSED_HEADERS, readConfiguredCorsOrigins } from './cors-constants';

describe('CORS options', () => {
  it('exposes Content-Disposition to cross-origin pages', () => {
    const options = buildCorsOptions({ CORS_ORIGIN: 'https://app.example.test' });
    expect(options.exposedHeaders).toEqual(['Content-Disposition']);
    expect(CORS_EXPOSED_HEADERS).toContain('Content-Disposition');
    expect(options.credentials).toBe(true);
    expect(options.origin).toEqual(['https://app.example.test']);
  });

  it('uses defaults outside production when CORS_ORIGIN is unset', () => {
    const origins = readConfiguredCorsOrigins({ NODE_ENV: 'development' });
    expect(origins.length).toBeGreaterThan(0);
  });

  it('throws in production when CORS_ORIGIN is unset', () => {
    expect(() => readConfiguredCorsOrigins({ NODE_ENV: 'production' })).toThrow(
      'CORS_ORIGIN is required in production',
    );
  });
});
