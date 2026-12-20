import type {
  RankingCriterionType,
  RankingFinishReason,
  RankingRaceStatus,
} from '../constants/ranking-constants';

export interface RankingRewardItemDto {
  itemId: number | null;
  itemName: string;
  quantity: number;
  imageRef: string | null;
  isExtraLife: boolean;
}

export interface RankingRewardPlaceDto {
  place: number;
  currencyAmount: number;
  items: RankingRewardItemDto[];
}

export interface RankingWinnerSummaryDto {
  place: number;
  studentAccountId: number;
  nickname: string;
  studentName?: string;
  studentSurname?: string;
  avatarUrl: string | null;
  scoreValue: number;
  rankName: string | null;
  achievedAt: string | null;
  rewardCurrencyGranted: number;
  rewardItemsGranted: Array<{ itemId: number | null; itemName: string; quantity: number }>;
}

export interface RankingRaceResponseDto {
  id: number;
  groupId: number;
  title: string;
  description: string | null;
  criterionType: RankingCriterionType;
  targetValue: number | null;
  targetRankId: number | null;
  targetRankName: string | null;
  targetRankPoints: number | null;
  winnerCount: 1 | 3;
  status: RankingRaceStatus;
  scheduledStartAt: string | null;
  startedAt: string | null;
  endsAt: string | null;
  finishedAt: string | null;
  finishReason: RankingFinishReason | null;
  rewards: RankingRewardPlaceDto[];
  winners: RankingWinnerSummaryDto[];
  participantCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RankingGroupOverviewResponseDto {
  serverNow: string;
  currencyMeta: {
    name: string | null;
    emoji: string | null;
  };
  showMemberAvatars: boolean;
  isLecturerView: boolean;
  activeRaces: RankingRaceResponseDto[];
  scheduledRaces: RankingRaceResponseDto[];
  latestFinishedRace: RankingRaceResponseDto | null;
  hasHistory: boolean;
  historyCount: number;
}

export interface RankingHistoryResponseDto {
  serverNow: string;
  currencyMeta: {
    name: string | null;
    emoji: string | null;
  };
  showMemberAvatars: boolean;
  isLecturerView: boolean;
  items: RankingRaceResponseDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RankingLeaderboardEntryDto {
  position: number;
  studentAccountId: number;
  nickname: string;
  studentName?: string;
  studentSurname?: string;
  avatarUrl: string | null;
  scoreValue: number;
  rankId: number | null;
  rankName: string | null;
  rankPoints: number | null;
  isCurrentUser: boolean;
  isWinner: boolean;
  winnerPlace: number | null;
  targetReached: boolean;
  achievedAt: string | null;
  rewardCurrencyGranted: number;
  rewardItemsGranted: Array<{ itemId: number | null; itemName: string; quantity: number }>;
}

export interface RankingLeaderboardResponseDto {
  serverNow: string;
  raceId: number;
  status: RankingRaceStatus;
  criterionType: RankingCriterionType;
  targetValue: number | null;
  targetRankId: number | null;
  targetRankName: string | null;
  targetRankPoints: number | null;
  winnerCount: 1 | 3;
  endsAt: string | null;
  showMemberAvatars: boolean;
  isLecturerView: boolean;
  items: RankingLeaderboardEntryDto[];
  myEntry: RankingLeaderboardEntryDto | null;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RankingRewardOptionsResponseDto {
  ranks: Array<{
    id: number;
    name: string;
    requiredPoints: number;
    icon: string | null;
  }>;
  items: Array<{
    id: number;
    name: string;
    imageRef: string | null;
    isPublished: boolean;
    isExtraLife: boolean;
  }>;
}

export interface RawLiveLeaderboardRow {
  enrollmentId: number;
  studentAccountId: number;
  nickname: string | null;
  studentName: string | null;
  studentSurname: string | null;
  avatarUrl: string | null;
  totalEarned: number;
  badgeCount: number;
  activityCount: number;
  rankId: number | null;
  rankName: string | null;
  rankPoints: number | null;
  scoreValue: number;
}
