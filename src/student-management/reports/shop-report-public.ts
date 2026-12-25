import type { GroupShopPurchaseLogEntry, GroupShopReport } from '../group-gamification-report.types';

const PURCHASE_INTERNAL_KEYS = ['studentName', 'studentSurname', 'studentNickname'] as const;

/**
 * JSON/XML must keep the frozen purchase-log keys.
 * PDF and CSV read the extra name fields from the in-memory report.
 */
export function publicReportModel(model: object): object {
  const record = model as Record<string, unknown>;
  if (isShopReport(record)) {
    return publicShopReport(record);
  }
  if (isRecord(record.shop) && isShopReport(record.shop)) {
    return { ...record, shop: publicShopReport(record.shop) };
  }
  return model;
}

function publicShopReport(report: GroupShopReport): GroupShopReport {
  if (report.purchases === undefined) {
    return report;
  }
  return {
    ...report,
    purchases: report.purchases.map(publicPurchaseLog),
  };
}

function publicPurchaseLog(entry: GroupShopPurchaseLogEntry): GroupShopPurchaseLogEntry {
  const copy: Record<string, unknown> = { ...entry };
  for (const key of PURCHASE_INTERNAL_KEYS) {
    delete copy[key];
  }
  return copy as unknown as GroupShopPurchaseLogEntry;
}

function isShopReport(value: Record<string, unknown>): value is GroupShopReport & Record<string, unknown> {
  return Array.isArray(value.items) && isRecord(value.totals) && isRecord(value.group);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
