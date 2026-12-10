import {
  REQUEST_METRICS_SKIPPED_METHOD,
  STATISTICS_BASE_PATH,
} from '../../constants/statistics-constants';

const ASSET_PREFIX = '/api/assets';
const ASSET_PREFIX_WITHOUT_API = '/assets';
const CLIENT_LOGS_SEGMENT = '/client-logs';
const STATISTICS_PREFIX = `/api/${STATISTICS_BASE_PATH}`;
const STATISTICS_PREFIX_WITHOUT_API = `/${STATISTICS_BASE_PATH}`;

/**
 * True when this request should be added to the statistics collector.
 * Static assets, client logs, the statistics API itself, and CORS preflight are left out.
 */
export function shouldCollectRequest(method: string, url: string): boolean {
  if (method.toUpperCase() === REQUEST_METRICS_SKIPPED_METHOD) {
    return false;
  }
  const path = url.split('?')[0] ?? '';
  if (path.startsWith(STATISTICS_PREFIX) || path.startsWith(STATISTICS_PREFIX_WITHOUT_API)) {
    return false;
  }
  if (path.startsWith(ASSET_PREFIX) || path.startsWith(ASSET_PREFIX_WITHOUT_API)) {
    return false;
  }
  if (path.includes(CLIENT_LOGS_SEGMENT)) {
    return false;
  }
  return true;
}
