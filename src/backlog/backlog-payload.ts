export type BacklogEventType =
  | 'STUDENT_JOINED'
  | 'INITIAL_RANK_ASSIGNED'
  | 'STUDENT_INITIAL_RANK_ASSIGNED'
  | 'STUDENT_BADGE_GRANTED'
  | 'STUDENT_BADGE_REVOKED'
  | 'SHOP_PURCHASE'
  | 'ITEM_USED'
  | 'ITEM_GIFTED'
  | 'LECTURER_ITEM_GIFT_CLAIMED'
  | 'ACTIVITY_COMPLETED'
  | 'RANK_UP'
  | 'BADGE_EARNED'
  | 'STAGE_ADDED'
  | 'BADGE_ADDED'
  | 'RANK_ADDED'
  | 'SHOP_ITEM_ADDED'
  | 'LIVES_SYSTEM_CHANGED'
  | 'SHOP_STATUS_CHANGED'
  | 'POST_ADDED'
  | 'STAGE_COMPLETED'
  | 'CURRENCY_ADDED'
  | 'LIVES_CHANGED'
  | 'RANKING_CREATED'
  | 'RANKING_UPCOMING'
  | 'RANKING_STARTED'
  | 'RANKING_ENDING_SOON'
  | 'RANKING_PODIUM_REACHED'
  | 'RANKING_FINISHED'
  | 'RANKING_REWARD_GRANTED'
  | 'RANKING_CANCELLED'
  | 'RANKING_LECTURER_STARTED'
  | 'RANKING_LECTURER_PODIUM_REACHED'
  | 'RANKING_LECTURER_FINISHED'
  | 'OTHER';

export type BacklogPayload = Record<string, unknown>;

export function serializeBacklogPayload(payload: BacklogPayload | string | null | undefined): string | null {
  if (payload == null) {
    return null;
  }
  if (typeof payload === 'string') {
    return payload;
  }
  return JSON.stringify(payload);
}

export function parseBacklogPayload(value: string | null | undefined): BacklogPayload {
  if (!value) {
    return {};
  }

  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as BacklogPayload;
    }
  } catch {
    return { message: value };
  }

  return { message: value };
}

export function backlogMessage(payload: BacklogPayload, fallback = ''): string {
  const message = payload.message;
  return typeof message === 'string' && message.trim().length > 0 ? message : fallback;
}
