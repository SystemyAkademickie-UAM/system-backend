import { WMI_PUBLIC_HOST, readConfiguredCorsOrigins } from '../../constants/cors-constants';

export type DomainStatus = {
  expectedHost: string;
  requestHost: string;
  servedFromExpectedDomain: boolean;
  corsAllowsExpectedDomain: boolean;
  corsOrigins: string[];
};

/**
 * Compares the host that opened the panel with the expected public host.
 */
export function readDomainStatus(requestHost: string): DomainStatus {
  const corsOrigins = readConfiguredCorsOrigins();
  return {
    expectedHost: WMI_PUBLIC_HOST,
    requestHost,
    servedFromExpectedDomain: requestHost === WMI_PUBLIC_HOST,
    corsAllowsExpectedDomain: corsOrigins.some((origin) => originHost(origin) === WMI_PUBLIC_HOST),
    corsOrigins,
  };
}

function originHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}
