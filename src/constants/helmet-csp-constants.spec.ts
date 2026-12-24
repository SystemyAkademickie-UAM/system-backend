import { buildHelmetCspDirectives, CSP_SRC_SELF, CSP_SRC_UNSAFE_INLINE } from './helmet-csp-constants';

describe('buildHelmetCspDirectives', () => {
  it('keeps scriptSrc to self outside Swagger', () => {
    expect(buildHelmetCspDirectives(false).scriptSrc).toEqual([CSP_SRC_SELF]);
  });

  it('allows unsafe-inline scripts only for Swagger docs', () => {
    expect(buildHelmetCspDirectives(true).scriptSrc).toEqual([CSP_SRC_SELF, CSP_SRC_UNSAFE_INLINE]);
  });
});
