import type { GroupReportStatistics } from './reports/group-report-statistics';

/** Completion state of one activity for one student. */
export type GroupReportActivityStatus = 'completed' | 'not_completed';

/** One activity column shared by every student in the report. */
export interface GroupReportActivityColumn {
  readonly id: number;
  readonly stageId: number;
  readonly stageName: string;
  readonly name: string;
  readonly reward: number;
  readonly isVisible: boolean;
}

/** One student's result for one activity. */
export interface GroupReportStudentActivity {
  readonly activityId: number;
  readonly status: GroupReportActivityStatus;
  readonly completedAt: string | null;
  readonly reward: number;
}

/** Badge earned by a student. Secret badges are returned unmasked. */
export interface GroupReportBadge {
  readonly id: number;
  readonly name: string;
  readonly rarity: string;
  readonly isSecret: boolean;
}

/** Item currently held by a student. */
export interface GroupReportOwnedItem {
  readonly itemId: number;
  readonly name: string;
  readonly quantity: number;
}

/** One shop purchase event. */
export interface GroupReportPurchaseEvent {
  readonly itemId: number | null;
  readonly name: string;
  readonly price: number;
  readonly at: string;
}

/** One item-use event. */
export interface GroupReportUseEvent {
  readonly itemId: number | null;
  readonly name: string;
  readonly at: string;
}

/** One student row of the group gamification report. */
export interface GroupReportStudent {
  readonly accountId: number;
  readonly name: string;
  readonly surname: string;
  readonly nickname: string;
  readonly email: string;
  readonly rank: { readonly id: number; readonly name: string; readonly requiredPoints: number } | null;
  readonly autoRank: boolean;
  readonly currency: number;
  readonly totalEarned: number;
  readonly lives: number;
  readonly livesLost: number;
  readonly activities: {
    readonly completed: number;
    readonly total: number;
    readonly items: readonly GroupReportStudentActivity[];
  };
  readonly badges: readonly GroupReportBadge[];
  readonly items: {
    readonly owned: readonly GroupReportOwnedItem[];
    readonly purchased: readonly GroupReportPurchaseEvent[];
    readonly usedHistory: readonly GroupReportUseEvent[];
    readonly purchasedCount: number;
    readonly usedCount: number;
  };
}

/** Full group gamification report. `group.id` is the public group id. */
export interface GroupGamificationReport {
  readonly generatedAt: string;
  readonly group: {
    readonly id: number;
    readonly name: string;
    readonly currency: string;
    readonly currencyEmoji: string;
    readonly livesEnabled: boolean;
    readonly livesLabel: string;
  };
  readonly activities: readonly GroupReportActivityColumn[];
  readonly students: readonly GroupReportStudent[];
}

/** One catalog or backlog-only shop item. */
export interface GroupShopReportItem {
  readonly itemId: number | null;
  readonly name: string;
  readonly categories: readonly string[];
  readonly isExtraLife: boolean;
  readonly isPublished: boolean;
  readonly listed: boolean;
  readonly basePrice: number | null;
  readonly minPrice: number | null;
  readonly stockQuantity: number | null;
  readonly perStudentLimit: number | null;
  readonly purchasedCount: number;
  readonly usedCount: number;
  readonly ownedNow: number;
  readonly revenue: number;
  readonly buyers: number;
  readonly lastPurchaseAt: string | null;
}

/** One line of the optional shop purchase log. */
export interface GroupShopPurchaseLogEntry {
  readonly at: string;
  readonly accountId: number | null;
  readonly student: string;
  readonly itemId: number | null;
  readonly itemName: string;
  readonly price: number;
  /** Internal PDF/CSV fields. Stripped from JSON and XML. */
  readonly studentName?: string;
  readonly studentSurname?: string;
  readonly studentNickname?: string;
}

/** Shop report for one group. `purchases` is present only when detail is requested. */
export interface GroupShopReport {
  readonly generatedAt: string;
  readonly group: {
    readonly id: number;
    readonly name: string;
    readonly shopOpen: boolean;
  };
  readonly items: readonly GroupShopReportItem[];
  readonly totals: {
    readonly purchases: number;
    readonly uses: number;
    readonly revenue: number;
    readonly distinctBuyers: number;
    readonly itemsListed: number;
    readonly itemsNeverBought: number;
  };
  readonly purchases?: readonly GroupShopPurchaseLogEntry[];
}

/**
 * Download JSON/XML of the group report.
 * Inline GET without `download=1` stays {@link GroupGamificationReport}.
 * Participant percent is `activities.completed / activities.total` and is not duplicated here.
 */
export interface GroupGamificationDownloadReport extends GroupGamificationReport {
  readonly shop: GroupShopReport;
  readonly statistics: GroupReportStatistics;
}
