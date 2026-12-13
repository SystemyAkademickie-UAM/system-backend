import { HttpStatus } from '@nestjs/common';

/** Preview of a token the caller can still join. */
export const JOIN_TOKEN_CODE_READY = 'ready';

/** Confirm succeeded and created or reused one enrollment. */
export const JOIN_TOKEN_CODE_ENROLLED = 'enrolled';

/** Caller is already enrolled. Confirm must not consume a use. */
export const JOIN_TOKEN_CODE_ALREADY_MEMBER = 'already_member';

export type JoinTokenFailureCode =
  | 'expired'
  | 'revoked'
  | 'exhausted'
  | 'not_found'
  | 'not_student'
  | 'wrong_organization';

export type JoinTokenLifetimeStatus = 'active' | 'expired' | 'revoked' | 'exhausted';

export type JoinTokenTeacherBody = {
  id: number;
  token: string;
  expiresAt: string | null;
  neverExpires: boolean;
  maxUses: number | null;
  useCount: number;
  label: string | null;
  createdAt: string;
};

export type JoinTokenListItem = JoinTokenTeacherBody & {
  status: JoinTokenLifetimeStatus;
};

export type JoinGroupPreview = {
  id: number;
  name: string;
  lecturerName: string;
};

export type JoinPreviewBody = {
  code: typeof JOIN_TOKEN_CODE_READY | typeof JOIN_TOKEN_CODE_ALREADY_MEMBER;
  group: JoinGroupPreview;
  expiresAt: string | null;
};

export type JoinEnrolledBody = {
  code: typeof JOIN_TOKEN_CODE_ENROLLED;
  groupId: number;
  enrollmentId: number;
};

export type JoinConfirmBody = JoinEnrolledBody | JoinPreviewBody;

/**
 * Revoked wins, then a due `expiresAt` (NULL is never expired), then exhausted, else active.
 */
export function resolveJoinTokenStatus(
  token: {
    revokedAt: Date | null;
    expiresAt: Date | null;
    maxUses: number | null;
    useCount: number;
  },
  asOf: Date,
): JoinTokenLifetimeStatus {
  if (token.revokedAt !== null) {
    return 'revoked';
  }
  if (token.expiresAt !== null && token.expiresAt.getTime() <= asOf.getTime()) {
    return 'expired';
  }
  if (token.maxUses !== null && token.useCount >= token.maxUses) {
    return 'exhausted';
  }
  return 'active';
}

/** HTTP status for a join-token failure body `{ code }`. */
export function httpStatusForJoinTokenFailure(code: JoinTokenFailureCode): HttpStatus {
  if (code === 'not_found') {
    return HttpStatus.NOT_FOUND;
  }
  if (code === 'not_student' || code === 'wrong_organization') {
    return HttpStatus.FORBIDDEN;
  }
  return HttpStatus.GONE;
}
