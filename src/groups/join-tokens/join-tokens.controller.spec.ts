import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { seconds } from '@nestjs/throttler';
import { ThrottlerGuard } from '@nestjs/throttler';

import { MAQ_SESSION_COOKIE_NAME } from '../../constants/session-constants';
import {
  AUTH_THROTTLE_TTL_SECONDS,
  JOIN_TOKEN_CONFIRM_THROTTLE_LIMIT,
  JOIN_TOKEN_CREATE_THROTTLE_LIMIT,
  JOIN_TOKEN_PREVIEW_THROTTLE_LIMIT,
} from '../../constants/throttler-constants';
import { GroupJoinTokensController, JoinByTokenController } from './join-tokens.controller';

const THROTTLE_LIMIT = 'THROTTLER:LIMITdefault';
const THROTTLE_TTL = 'THROTTLER:TTLdefault';
const API_SECURITY = 'swagger/apiSecurity';

describe('Join token controllers', () => {
  it('exposes teacher routes and student join routes', () => {
    expect(Reflect.getMetadata(PATH_METADATA, GroupJoinTokensController)).toBe('groups');
    expect(Reflect.getMetadata(PATH_METADATA, JoinByTokenController)).toBe('join');
    expect(Reflect.getMetadata(PATH_METADATA, GroupJoinTokensController.prototype.create)).toBe(
      ':groupId/join-tokens',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, GroupJoinTokensController.prototype.create)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PATH_METADATA, GroupJoinTokensController.prototype.revoke)).toBe(
      ':groupId/join-tokens/:tokenId',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, GroupJoinTokensController.prototype.revoke)).toBe(
      RequestMethod.DELETE,
    );
    expect(Reflect.getMetadata(PATH_METADATA, JoinByTokenController.prototype.preview)).toBe(':token');
    expect(Reflect.getMetadata(METHOD_METADATA, JoinByTokenController.prototype.preview)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, JoinByTokenController.prototype.confirm)).toBe(
      RequestMethod.POST,
    );
  });

  it('requires the session cookie on teacher and student controllers', () => {
    const expected = expect.arrayContaining([{ [MAQ_SESSION_COOKIE_NAME]: [] }]);
    expect(Reflect.getMetadata(API_SECURITY, GroupJoinTokensController)).toEqual(expected);
    expect(Reflect.getMetadata(API_SECURITY, JoinByTokenController)).toEqual(expected);
  });

  it('throttles create, preview, and confirm per IP and leaves list and revoke unthrottled', () => {
    const ttl = seconds(AUTH_THROTTLE_TTL_SECONDS);
    expect(Reflect.getMetadata(GUARDS_METADATA, GroupJoinTokensController.prototype.create)).toContain(
      ThrottlerGuard,
    );
    expect(Reflect.getMetadata(THROTTLE_LIMIT, GroupJoinTokensController.prototype.create)).toBe(
      JOIN_TOKEN_CREATE_THROTTLE_LIMIT,
    );
    expect(Reflect.getMetadata(THROTTLE_TTL, GroupJoinTokensController.prototype.create)).toBe(ttl);
    expect(Reflect.getMetadata(GUARDS_METADATA, JoinByTokenController.prototype.preview)).toContain(
      ThrottlerGuard,
    );
    expect(Reflect.getMetadata(THROTTLE_LIMIT, JoinByTokenController.prototype.preview)).toBe(
      JOIN_TOKEN_PREVIEW_THROTTLE_LIMIT,
    );
    expect(Reflect.getMetadata(THROTTLE_TTL, JoinByTokenController.prototype.preview)).toBe(ttl);
    expect(Reflect.getMetadata(GUARDS_METADATA, JoinByTokenController.prototype.confirm)).toContain(
      ThrottlerGuard,
    );
    expect(Reflect.getMetadata(THROTTLE_LIMIT, JoinByTokenController.prototype.confirm)).toBe(
      JOIN_TOKEN_CONFIRM_THROTTLE_LIMIT,
    );
    expect(Reflect.getMetadata(THROTTLE_TTL, JoinByTokenController.prototype.confirm)).toBe(ttl);
    expect(Reflect.getMetadata(GUARDS_METADATA, GroupJoinTokensController.prototype.list)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, GroupJoinTokensController.prototype.revoke)).toBeUndefined();
  });
});
