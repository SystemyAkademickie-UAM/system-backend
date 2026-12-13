import {
  BadRequestException,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import type { Request } from 'express';
import { QueryFailedError } from 'typeorm';

import { SessionService, type SessionSubject } from '../../auth/session/session.service';
import { ENROLL_RESULT_DB_ERROR, ENROLL_RESULT_GROUP_NOT_FOUND } from '../../constants/group-enroll-api-constants';
import { JOIN_TOKEN_PARAM_PATTERN } from '../../constants/join-token-constants';
import { AccountEntity } from '../../database/entities/account.entity';
import { EnrollmentEntity } from '../../database/entities/enrollment.entity';
import { GroupEntity } from '../../database/entities/group.entity';
import { GroupJoinTokenEntity } from '../../database/entities/group-join-token.entity';
import { UserEntity } from '../../database/entities/user.entity';
import { UserRolesService } from '../../user-roles/user-roles-service';
import { GroupAuthorizationService } from '../group-authorization.service';
import { GroupsEnrollmentService } from '../groups-enrollment-service';
import { JoinTokensService } from './join-tokens.service';

const GROUP_ID = 1;
const PUBLIC_GROUP_ID = 100001;
const STUDENT_ACCOUNT_ID = 42;
const TOKEN_ID = 7;
const VALID_TOKEN = 'abcdefghijklmnopqrstuvwxyz0123456789ABCD';
const CLOCK = '2026-01-01T00:00:00.000Z';
const FAR_FUTURE = '2099-01-01T00:00:00.000Z';

const REQUEST = {} as Request;

function subject(overrides: Partial<SessionSubject> = {}): SessionSubject {
  return {
    userId: 4,
    activeRole: 'student',
    sessionId: 1,
    organizationId: 9,
    ...overrides,
  };
}

function tokenRow(overrides: Partial<GroupJoinTokenEntity> = {}): GroupJoinTokenEntity {
  return {
    id: TOKEN_ID,
    groupId: GROUP_ID,
    token: VALID_TOKEN,
    label: null,
    createdByAccountId: 55,
    expiresAt: null,
    maxUses: null,
    useCount: 0,
    revokedAt: null,
    createdAt: new Date('2020-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function uniqueViolation(): QueryFailedError {
  return new QueryFailedError('INSERT', [], { code: '23505' } as unknown as Error);
}

type CountQuery = {
  andWhere: jest.Mock;
  getCount: jest.Mock;
};

type Harness = {
  service: JoinTokensService;
  tokens: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  countQuery: CountQuery;
  groups: { findOne: jest.Mock };
  accounts: { findOne: jest.Mock };
  users: { findOne: jest.Mock };
  enrollments: { findOne: jest.Mock };
  session: { resolveSubjectFromRequest: jest.Mock };
  roles: { findAccountIdForRoleInOrganization: jest.Mock };
  authorization: { assertLecturerOwnsGroupFromRequest: jest.Mock };
  enrollmentService: {
    groupBelongsToStudentOrganization: jest.Mock;
    enrollStudentById: jest.Mock;
  };
  query: jest.Mock;
  transaction: jest.Mock;
};

async function compile(): Promise<Harness> {
  const andWhere = jest.fn().mockReturnThis();
  const where = jest.fn().mockReturnThis();
  const getCount = jest.fn().mockResolvedValue(0);
  const countQuery = { andWhere, getCount };
  const tokens = {
    create: jest.fn((row: Partial<GroupJoinTokenEntity>) => row),
    save: jest.fn(async (row: Partial<GroupJoinTokenEntity>) => ({
      ...tokenRow(),
      ...row,
      id: TOKEN_ID,
      useCount: row.useCount ?? 0,
      revokedAt: row.revokedAt ?? null,
      createdAt: row.createdAt ?? new Date(CLOCK),
    })),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(null),
    createQueryBuilder: jest.fn(() => ({ where, andWhere, getCount })),
  };
  const groups = {
    findOne: jest.fn().mockResolvedValue({ id: GROUP_ID, name: 'Algebra', teacherAccountId: 3 }),
  };
  const accounts = { findOne: jest.fn().mockResolvedValue({ id: 3, userId: 8 }) };
  const users = { findOne: jest.fn().mockResolvedValue({ id: 8, name: 'Ada', surname: 'Lovelace' }) };
  const enrollments = { findOne: jest.fn().mockResolvedValue(null) };
  const session = { resolveSubjectFromRequest: jest.fn().mockResolvedValue(subject()) };
  const roles = { findAccountIdForRoleInOrganization: jest.fn().mockResolvedValue(STUDENT_ACCOUNT_ID) };
  const authorization = { assertLecturerOwnsGroupFromRequest: jest.fn().mockResolvedValue(55) };
  const enrollmentService = {
    groupBelongsToStudentOrganization: jest.fn().mockResolvedValue(true),
    enrollStudentById: jest.fn().mockResolvedValue({ enrollmentId: 15, groupId: GROUP_ID }),
  };
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('FOR UPDATE')) {
      return [{ id: TOKEN_ID }];
    }
    if (sql.includes('use_count + 1')) {
      return [{ id: TOKEN_ID }];
    }
    return [];
  });
  const transaction = jest.fn(async (callback: (manager: { query: jest.Mock }) => Promise<unknown>) =>
    callback({ query }),
  );

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      JoinTokensService,
      { provide: SessionService, useValue: session },
      { provide: UserRolesService, useValue: roles },
      { provide: GroupAuthorizationService, useValue: authorization },
      { provide: GroupsEnrollmentService, useValue: enrollmentService },
      { provide: getDataSourceToken(), useValue: { transaction } },
      { provide: getRepositoryToken(GroupJoinTokenEntity), useValue: tokens },
      { provide: getRepositoryToken(GroupEntity), useValue: groups },
      { provide: getRepositoryToken(AccountEntity), useValue: accounts },
      { provide: getRepositoryToken(UserEntity), useValue: users },
      { provide: getRepositoryToken(EnrollmentEntity), useValue: enrollments },
    ],
  }).compile();

  return {
    service: module.get(JoinTokensService),
    tokens,
    countQuery,
    groups,
    accounts,
    users,
    enrollments,
    session,
    roles,
    authorization,
    enrollmentService,
    query,
    transaction,
  };
}

async function expectCode(promise: Promise<unknown>, status: number, code: string): Promise<void> {
  try {
    await promise;
  } catch (err: unknown) {
    expect(err).toBeInstanceOf(HttpException);
    const httpError = err as HttpException;
    expect(httpError.getStatus()).toBe(status);
    expect(httpError.getResponse()).toEqual({ code });
    return;
  }
  throw new Error(`expected HTTP ${status} ${code}`);
}

function useClock(iso: string): void {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'setTimeout', 'setInterval'],
  });
}

describe('JoinTokensService', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('create', () => {
    it('defaults an omitted ttl to 24 hours', async () => {
      const harness = await compile();
      useClock(CLOCK);
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const created = await harness.service.create(REQUEST, GROUP_ID, {});
      expect(created.expiresAt).toBe('2026-01-02T00:00:00.000Z');
      expect(created.neverExpires).toBe(false);
      expect(created.useCount).toBe(0);
      expect(created.maxUses).toBeNull();
      expect(created.label).toBeNull();
      expect(created.id).toBe(TOKEN_ID);
      expect(JOIN_TOKEN_PARAM_PATTERN.test(created.token)).toBe(true);
      expect(log.mock.calls.every((call) => !String(call[0]).includes(created.token))).toBe(true);
    });

    it('stores a 72 hour lifetime', async () => {
      const harness = await compile();
      useClock(CLOCK);
      const created = await harness.service.create(REQUEST, GROUP_ID, { ttlMinutes: 4320 });
      expect(created.expiresAt).toBe('2026-01-04T00:00:00.000Z');
      expect(created.neverExpires).toBe(false);
    });

    it('stores a custom lifetime inside the allowed range', async () => {
      const harness = await compile();
      useClock(CLOCK);
      const created = await harness.service.create(REQUEST, GROUP_ID, { ttlMinutes: 90, label: '  Lab  ' });
      expect(created.expiresAt).toBe('2026-01-01T01:30:00.000Z');
      expect(created.label).toBe('Lab');
    });

    it('stores explicit null ttl as a never-expiring token', async () => {
      const harness = await compile();
      const created = await harness.service.create(REQUEST, GROUP_ID, { ttlMinutes: null });
      expect(created.expiresAt).toBeNull();
      expect(created.neverExpires).toBe(true);
      expect(harness.tokens.save).toHaveBeenCalledWith(expect.objectContaining({ expiresAt: null }));
    });

    it.each([0, 4, 525601, '60', 1.5])('rejects ttlMinutes %p', async (ttlMinutes) => {
      const harness = await compile();
      await expect(
        harness.service.create(REQUEST, GROUP_ID, { ttlMinutes } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(harness.tokens.save).not.toHaveBeenCalled();
    });

    it('counts never-expiring tokens toward the cap and ignores expired or revoked ones', async () => {
      const harness = await compile();
      harness.countQuery.getCount.mockResolvedValue(20);
      await expect(harness.service.create(REQUEST, GROUP_ID, { ttlMinutes: null })).rejects.toBeInstanceOf(
        ConflictException,
      );
      const fragments = harness.countQuery.andWhere.mock.calls.map((call) => String(call[0]));
      expect(fragments).toEqual(expect.arrayContaining([
        expect.stringContaining('revoked_at IS NULL'),
        expect.stringContaining('expires_at IS NULL'),
        expect.stringContaining('max_uses IS NULL'),
      ]));
      expect(harness.tokens.save).not.toHaveBeenCalled();
    });

    it('retries when the generated token collides', async () => {
      const harness = await compile();
      harness.tokens.save.mockRejectedValueOnce(uniqueViolation()).mockImplementationOnce(async (row: Partial<GroupJoinTokenEntity>) => ({
        ...tokenRow(),
        ...row,
        id: 8,
        createdAt: new Date(CLOCK),
      }));
      const created = await harness.service.create(REQUEST, GROUP_ID, {});
      expect(harness.tokens.save).toHaveBeenCalledTimes(2);
      expect(created.id).toBe(8);
    });
  });

  describe('list', () => {
    it('keeps a never-expiring token active long after creation and reports the other statuses', async () => {
      const harness = await compile();
      useClock(FAR_FUTURE);
      harness.tokens.find.mockResolvedValue([
        tokenRow({ id: 1, expiresAt: null, revokedAt: null, maxUses: null, useCount: 0 }),
        tokenRow({ id: 2, expiresAt: new Date('2021-01-01T00:00:00.000Z') }),
        tokenRow({ id: 3, expiresAt: null, revokedAt: new Date('2024-01-01T00:00:00.000Z') }),
        tokenRow({ id: 4, expiresAt: null, maxUses: 2, useCount: 2 }),
      ]);
      const listed = await harness.service.list(REQUEST, GROUP_ID);
      expect(harness.tokens.find).toHaveBeenCalledWith({
        where: { groupId: GROUP_ID },
        order: { createdAt: 'DESC', id: 'DESC' },
      });
      expect(listed.map((item) => [item.id, item.status, item.neverExpires])).toEqual([
        [1, 'active', true],
        [2, 'expired', false],
        [3, 'revoked', true],
        [4, 'exhausted', true],
      ]);
    });
  });

  describe('revoke', () => {
    it('sets revoked_at once and ignores a second revoke', async () => {
      const harness = await compile();
      harness.tokens.findOne
        .mockResolvedValueOnce(tokenRow({ revokedAt: null }))
        .mockResolvedValueOnce(tokenRow({ revokedAt: new Date('2026-06-01T00:00:00.000Z') }));
      await harness.service.revoke(REQUEST, GROUP_ID, TOKEN_ID);
      await harness.service.revoke(REQUEST, GROUP_ID, TOKEN_ID);
      expect(harness.tokens.save).toHaveBeenCalledTimes(1);
      expect(harness.tokens.save.mock.calls[0][0].revokedAt).toBeInstanceOf(Date);
    });

    it('returns not_found when the token belongs to another group', async () => {
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(null);
      await expectCode(harness.service.revoke(REQUEST, GROUP_ID, 99), 404, 'not_found');
      expect(harness.tokens.save).not.toHaveBeenCalled();
    });
  });

  describe('preview', () => {
    it('returns ready for a never-expiring token long after creation', async () => {
      const harness = await compile();
      useClock(FAR_FUTURE);
      harness.tokens.findOne.mockResolvedValue(tokenRow({ createdAt: new Date('2020-01-01T00:00:00.000Z') }));
      const preview = await harness.service.preview(REQUEST, VALID_TOKEN);
      expect(preview).toEqual({
        code: 'ready',
        group: { id: PUBLIC_GROUP_ID, name: 'Algebra', lecturerName: 'Ada Lovelace' },
        expiresAt: null,
      });
    });

    it('returns revoked for a revoked never-expiring token', async () => {
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(tokenRow({ revokedAt: new Date('2020-01-01T00:00:00.000Z') }));
      await expectCode(harness.service.preview(REQUEST, VALID_TOKEN), 410, 'revoked');
    });

    it('returns expired, exhausted, not_found, not_student, wrong_organization, and already_member', async () => {
      const expired = await compile();
      expired.tokens.findOne.mockResolvedValue(tokenRow({ expiresAt: new Date('2000-01-01T00:00:00.000Z') }));
      await expectCode(expired.service.preview(REQUEST, VALID_TOKEN), 410, 'expired');

      const exhausted = await compile();
      exhausted.tokens.findOne.mockResolvedValue(tokenRow({ maxUses: 1, useCount: 1 }));
      await expectCode(exhausted.service.preview(REQUEST, VALID_TOKEN), 410, 'exhausted');

      const missing = await compile();
      missing.tokens.findOne.mockResolvedValue(null);
      await expectCode(missing.service.preview(REQUEST, VALID_TOKEN), 404, 'not_found');

      const notStudent = await compile();
      notStudent.tokens.findOne.mockResolvedValue(tokenRow());
      notStudent.roles.findAccountIdForRoleInOrganization.mockResolvedValue(null);
      await expectCode(notStudent.service.preview(REQUEST, VALID_TOKEN), 403, 'not_student');
      expect(notStudent.groups.findOne).not.toHaveBeenCalled();

      const wrongOrg = await compile();
      wrongOrg.tokens.findOne.mockResolvedValue(tokenRow());
      wrongOrg.enrollmentService.groupBelongsToStudentOrganization.mockResolvedValue(false);
      await expectCode(wrongOrg.service.preview(REQUEST, VALID_TOKEN), 403, 'wrong_organization');
      expect(wrongOrg.users.findOne).not.toHaveBeenCalled();

      const member = await compile();
      member.tokens.findOne.mockResolvedValue(tokenRow());
      member.enrollments.findOne.mockResolvedValue({ id: 4 });
      await expect(member.service.preview(REQUEST, VALID_TOKEN)).resolves.toMatchObject({
        code: 'already_member',
        group: { id: PUBLIC_GROUP_ID },
      });
    });

    it('rejects a malformed token before querying', async () => {
      const harness = await compile();
      await expectCode(harness.service.preview(REQUEST, 'short'), 404, 'not_found');
      await expectCode(harness.service.preview(REQUEST, `${'a'.repeat(20)}+`), 404, 'not_found');
      expect(harness.tokens.findOne).not.toHaveBeenCalled();
    });

    it('does not query when the caller has no session', async () => {
      const harness = await compile();
      harness.session.resolveSubjectFromRequest.mockResolvedValue(null);
      await expect(harness.service.preview(REQUEST, VALID_TOKEN)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(harness.tokens.findOne).not.toHaveBeenCalled();
    });
  });

  describe('confirm', () => {
    it('enrolls a never-expiring token long after creation', async () => {
      const harness = await compile();
      useClock(FAR_FUTURE);
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      harness.tokens.findOne.mockResolvedValue(tokenRow());
      const confirmed = await harness.service.confirm(REQUEST, VALID_TOKEN);
      expect(confirmed).toEqual({ code: 'enrolled', groupId: PUBLIC_GROUP_ID, enrollmentId: 15 });
      expect(harness.enrollmentService.enrollStudentById).toHaveBeenCalledWith(STUDENT_ACCOUNT_ID, GROUP_ID);
      const claim = harness.query.mock.calls.find((call) => String(call[0]).includes('use_count + 1'));
      expect(claim?.[0]).toEqual(expect.stringContaining('expires_at IS NULL'));
      expect(claim?.[0]).toEqual(expect.stringContaining('NOT EXISTS'));
      expect(JSON.stringify(harness.query.mock.calls)).not.toContain(VALID_TOKEN);
      expect(log.mock.calls.every((call) => !String(call[0]).includes(VALID_TOKEN))).toBe(true);
    });

    it('does not consume a use when the student is already a member', async () => {
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(tokenRow());
      harness.enrollments.findOne.mockResolvedValue({ id: 4 });
      const confirmed = await harness.service.confirm(REQUEST, VALID_TOKEN);
      expect(confirmed).toMatchObject({ code: 'already_member', group: { id: PUBLIC_GROUP_ID } });
      expect(harness.transaction).not.toHaveBeenCalled();
      expect(harness.enrollmentService.enrollStudentById).not.toHaveBeenCalled();
    });

    it.each([
      ['expired', tokenRow({ expiresAt: new Date('2000-01-01T00:00:00.000Z') })],
      ['revoked', tokenRow({ expiresAt: null, revokedAt: new Date('2020-01-01T00:00:00.000Z') })],
      ['exhausted', tokenRow({ maxUses: 1, useCount: 1 })],
    ] as const)('returns %s without enrolling', async (code, row) => {
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(row);
      await expectCode(harness.service.confirm(REQUEST, VALID_TOKEN), 410, code);
      expect(harness.transaction).not.toHaveBeenCalled();
      expect(harness.enrollmentService.enrollStudentById).not.toHaveBeenCalled();
    });

    it('returns wrong_organization and not_student without enrolling', async () => {
      const wrongOrg = await compile();
      wrongOrg.tokens.findOne.mockResolvedValue(tokenRow());
      wrongOrg.enrollmentService.groupBelongsToStudentOrganization.mockResolvedValue(false);
      await expectCode(wrongOrg.service.confirm(REQUEST, VALID_TOKEN), 403, 'wrong_organization');
      expect(wrongOrg.enrollmentService.enrollStudentById).not.toHaveBeenCalled();

      const notStudent = await compile();
      notStudent.tokens.findOne.mockResolvedValue(tokenRow());
      notStudent.roles.findAccountIdForRoleInOrganization.mockResolvedValue(null);
      await expectCode(notStudent.service.confirm(REQUEST, VALID_TOKEN), 403, 'not_student');
      expect(notStudent.enrollmentService.enrollStudentById).not.toHaveBeenCalled();
    });

    it('does not enroll when the atomic update returns zero rows', async () => {
      const harness = await compile();
      harness.tokens.findOne
        .mockResolvedValueOnce(tokenRow())
        .mockResolvedValueOnce(tokenRow({ maxUses: 1, useCount: 1 }));
      harness.query.mockImplementation(async (sql: string) => {
        if (sql.includes('FOR UPDATE')) {
          return [{ id: TOKEN_ID }];
        }
        return [];
      });
      await expectCode(harness.service.confirm(REQUEST, VALID_TOKEN), 410, 'exhausted');
      expect(harness.enrollmentService.enrollStudentById).not.toHaveBeenCalled();
    });

    it('releases the use when enrollStudentById returns a negative id', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(tokenRow());
      harness.enrollmentService.enrollStudentById.mockResolvedValue({
        enrollmentId: ENROLL_RESULT_GROUP_NOT_FOUND,
        groupId: GROUP_ID,
      });
      await expectCode(harness.service.confirm(REQUEST, VALID_TOKEN), 403, 'wrong_organization');
      expect(harness.query).toHaveBeenCalledWith(expect.stringContaining('GREATEST'), [TOKEN_ID]);
      expect(JSON.stringify(harness.query.mock.calls)).not.toContain(VALID_TOKEN);
    });

    it('releases the use and returns 500 when enrollment fails in the database', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const harness = await compile();
      harness.tokens.findOne.mockResolvedValue(tokenRow());
      harness.enrollmentService.enrollStudentById.mockResolvedValue({
        enrollmentId: ENROLL_RESULT_DB_ERROR,
        groupId: GROUP_ID,
      });
      await expect(harness.service.confirm(REQUEST, VALID_TOKEN)).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
      expect(harness.query).toHaveBeenCalledWith(expect.stringContaining('GREATEST'), [TOKEN_ID]);
    });
  });
});
