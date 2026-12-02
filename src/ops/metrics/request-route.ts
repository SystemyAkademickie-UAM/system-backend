import type { Request } from 'express';

import {
  REQUEST_METRICS_ROUTE_MAX_LENGTH,
  REQUEST_METRICS_UNMATCHED_ROUTE,
} from '../../constants/statistics-constants';

type RoutedRequest = Request & { route?: { path?: unknown } };

/**
 * Route pattern such as `/api/groups/:groupId/enroll`. Concrete ids and query strings are not stored.
 */
export function resolveRequestRouteLabel(req: Request): string {
  const routePath = (req as RoutedRequest).route?.path;
  if (typeof routePath !== 'string' || routePath.length === 0) {
    return REQUEST_METRICS_UNMATCHED_ROUTE;
  }
  const baseUrl = typeof req.baseUrl === 'string' ? req.baseUrl : '';
  const alreadyAbsolute = routePath.startsWith('/api/') || (baseUrl.length > 0 && routePath.startsWith(baseUrl));
  if (alreadyAbsolute) {
    return routePath.slice(0, REQUEST_METRICS_ROUTE_MAX_LENGTH);
  }
  const combined = routePath.startsWith('/') ? `${baseUrl}${routePath}` : `${baseUrl}/${routePath}`;
  if (combined.length === 0) {
    return REQUEST_METRICS_UNMATCHED_ROUTE;
  }
  return combined.slice(0, REQUEST_METRICS_ROUTE_MAX_LENGTH);
}
