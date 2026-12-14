import { buildCorsOptions, CORS_EXPOSED_HEADERS } from './cors-constants';

describe('CORS options', () => {
  it('exposes Content-Disposition to cross-origin pages', () => {
    const options = buildCorsOptions({ CORS_ORIGIN: 'https://app.example.test' });
    expect(options.exposedHeaders).toEqual(['Content-Disposition']);
    expect(CORS_EXPOSED_HEADERS).toContain('Content-Disposition');
    expect(options.credentials).toBe(true);
    expect(options.origin).toEqual(['https://app.example.test']);
  });
});
