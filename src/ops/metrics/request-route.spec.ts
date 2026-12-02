import type { Request } from 'express';

import { resolveRequestRouteLabel } from './request-route';

describe('resolveRequestRouteLabel', () => {
  it('joins the Nest base URL with the controller path', () => {
    const req = { baseUrl: '/api', route: { path: '/groups/:groupId' } } as unknown as Request;

    expect(resolveRequestRouteLabel(req)).toBe('/api/groups/:groupId');
  });

  it('does not prefix a path that already starts with /api/', () => {
    const req = { baseUrl: '/api', route: { path: '/api/groups/:groupId' } } as unknown as Request;

    expect(resolveRequestRouteLabel(req)).toBe('/api/groups/:groupId');
  });

  it('returns unmatched when Express has no route', () => {
    const req = { baseUrl: '/api', originalUrl: '/api/missing' } as unknown as Request;

    expect(resolveRequestRouteLabel(req)).toBe('unmatched');
  });
});
