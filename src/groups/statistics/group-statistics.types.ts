export interface GroupStatisticsBadgeTierItem {
  tierId: number;
  tierName: string;
  defaultKey: string | null;
  color: string | null;
  availableCount: number;
  earnedCount: number;
}

export interface GroupStatisticsPopularBadgeItem {
  badgeId: number;
  name: string | null;
  isSecret: boolean;
  earnedCount: number;
  sharePercent: number;
}

export interface GroupStatisticsPopularShopItem {
  itemId: number;
  name: string;
  isExtraLife: boolean;
  purchaseCount: number;
}

export interface GroupStatisticsStageBreakdownItem {
  stageId: number;
  name: string;
  activitiesCount: number;
  completionsCount: number;
  completionRatePercent: number;
}

export interface GroupStatisticsRankDistributionItem {
  rankId: number;
  name: string;
  requiredPoints: number;
  studentsCount: number;
  sharePercent: number;
}

export interface GroupStatisticsStudentItem {
  accountId: number;
  name: string | null;
  surname: string | null;
  nickname: string | null;
  currentBalance: number;
  totalEarned: number;
  rankName: string | null;
  completedActivities: number;
  earnedBadges: number;
  purchasesCount: number;
  lives: number | null;
}

export interface GroupStatisticsResponseBody {
  groupId: number;
  generatedAt: string;
  cacheTtlSeconds: number;
  canViewStudentNames?: boolean;
  studentNamesIncluded?: boolean;
  students?: GroupStatisticsStudentItem[];
  currencyMeta: {
    name: string | null;
    emoji: string | null;
  };
  members: {
    enrolledStudents: number;
    activeLast7Days: number;
    activeLast30Days: number;
    postsPublished: number;
  };
  currency: {
    totalEarned: number;
    totalCurrentBalance: number;
    totalSpent: number;
    averageEarned: number;
    averageBalance: number;
    medianEarned: number;
    maxCurrentBalance: number;
    maxTotalEarned: number;
  };
  badges: {
    totalAvailable: number;
    totalEarned: number;
    uniqueBadgesEarned: number;
    studentsWithBadge: number;
    averagePerStudent: number;
    maxEarnedBySingleStudent: number;
    byTier: GroupStatisticsBadgeTierItem[];
    mostPopular: GroupStatisticsPopularBadgeItem[];
  };
  shop: {
    publishedItems: number;
    totalPurchased: number;
    totalUsed: number;
    currentlyHeldInInventories: number;
    totalCurrencySpent: number;
    mostPopularItems: GroupStatisticsPopularShopItem[];
  };
  activities: {
    totalStages: number;
    totalActivities: number;
    totalCompletions: number;
    averageCompletionRatePercent: number;
    maxCompletedBySingleStudent: number;
    stageBreakdown: GroupStatisticsStageBreakdownItem[];
  };
  ranks: {
    totalRanks: number;
    assignedStudents: number;
    distribution: GroupStatisticsRankDistributionItem[];
  };
  lives: {
    enabled: boolean;
    label: string | null;
    maxLives: number | null;
    startingLives: number | null;
    averageLives: number;
    studentsWithFullLives: number;
    studentsWithZeroLives: number;
    extraLivesPurchased: number;
  };
}
