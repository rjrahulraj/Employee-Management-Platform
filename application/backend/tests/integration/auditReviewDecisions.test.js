import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, CSRF_HEADER } from '../helpers/auth.js';
import {
  PASSWORD,
  sha256,
  login,
  logout,
  refresh,
  issuedCookieNames,
  expectBothCookiesCleared,
  expectError,
  createFreshApi,
  restoreFreshApps,
} from '../helpers/authApi.js';
import { createAdminSession, countActiveTokens, seedSessions } from '../helpers/usersApi.js';
import { commitChangeDuring, startBehindUserLocks } from '../helpers/locks.js';
import {
  AUDIT_MESSAGE,
  auditClient,
  seedAuditLog,
  expectAuditEvents,
  countAuditRows,
  breakAuditPersistence,
  repairAuditPersistence,
  expectSafeServerError,
} from '../helpers/auditApi.js';
import { issueRefreshToken } from '../../src/services/refreshToken.service.js';
import { createApp } from '../../src/app.js';

/** Behaviour approved or confirmed during code review: AC1, AC5, AC9. */

let api;

beforeEach(async () => {
  await repairAuditPersistence();
  await resetDb();
  api = request(createApp());
});

afterEach(async () => {
  await repairAuditPersistence();
  await restoreFreshApps();
});

describe('logins rejected before the credentials are checked', () => {
  const postLogin = () => api.post('/api/v1/auth/login').set(CSRF_HEADER);
  const email = 'someone@example.com';

  it.each([
    ['an empty body', () => postLogin().send({})],
    ['a malformed email', () => postLogin().send({ email: 'not-an-email', password: PASSWORD })],
    ['a missing password', () => postLogin().send({ email })],
    ['an empty password', () => postLogin().send({ email, password: '' })],
    ['an oversized password', () => postLogin().send({ email, password: 'x'.repeat(129) })],
    [
      'malformed JSON',
      () => postLogin().set('Content-Type', 'application/json').send('{"email": '),
    ],
  ])('AL-185 records nothing for a 400 caused by %s (AC1)', async (_label, send) => {
    const res = await send();

    expectError(res, 400, 'VALIDATION_ERROR');
    await expectAuditEvents([]);
  });

  it('AL-186 records nothing for a 429 (AC1)', async () => {
    const limited = await createFreshApi({ LOGIN_RATE_LIMIT_MAX: '1' });
    const user = await createUser();
    // Uses up the allowance without reaching the credentials check.
    expect((await limited.post('/api/v1/auth/login').set(CSRF_HEADER).send({})).status).toBe(400);

    const wrong = await login(limited, user.email, 'Synthetic-Wrong-Pass-1!');
    const right = await login(limited, user.email);

    expectError(wrong, 429, 'RATE_LIMIT_EXCEEDED');
    expectError(right, 429, 'RATE_LIMIT_EXCEEDED');
    await expectAuditEvents([]);
  });
});

it('AL-187 records nothing when an expired, unrevoked token is logged out (AC1)', async () => {
  const user = await createUser();
  const { rawToken } = await issueRefreshToken(user.id, {
    expiresAt: new Date(Date.now() - 1000),
  });

  const res = await logout(api, rawToken);

  expect(res.status).toBe(200);
  expectBothCookiesCleared(res);
  await expectAuditEvents([]);
});

describe('action and entityType filters', () => {
  const USER_ROW = '00000000-0000-4000-8000-000000000001';
  const DEPARTMENT_ROW = '00000000-0000-4000-8000-000000000002';
  let logs;

  beforeEach(async () => {
    logs = auditClient(api, await createAdminSession());
    await seedAuditLog({
      id: USER_ROW,
      action: 'USER_UPDATED',
      entityType: 'USER',
      outcome: 'SUCCESS',
    });
    await seedAuditLog({
      id: DEPARTMENT_ROW,
      action: 'DEPARTMENT_CREATED',
      entityType: 'DEPARTMENT',
      outcome: 'SUCCESS',
    });
  });

  it.each([
    [{ action: 'department_created' }, DEPARTMENT_ROW],
    [{ action: 'User_Updated' }, USER_ROW],
    [{ entityType: 'department' }, DEPARTMENT_ROW],
    [{ entityType: 'uSeR' }, USER_ROW],
  ])('AL-188 ignores letter case: %o (AC5)', async (query, id) => {
    const res = await logs.list(query);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([id]);
    expect(res.body.meta.total).toBe(1);
  });

  it.each([[{ action: 'NOT_AN_ACTION' }], [{ entityType: 'invoice' }]])(
    'AL-189 returns an empty list for an unknown value: %o (AC5)',
    async (query) => {
      const res = await logs.list(query);

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toEqual({
        success: true,
        message: AUDIT_MESSAGE,
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      });
    },
  );
});

describe('audit failure for the refresh that loses the claim (AC9)', () => {
  async function signedIn() {
    const user = await createUser();
    const [session] = await seedSessions(user.id, 1);
    return { user, session };
  }

  async function expectRefusedAndRevoked(res, userId) {
    expectSafeServerError(res);
    expect(issuedCookieNames(res)).toEqual([]);
    expect(await countActiveTokens(userId)).toBe(0);
    expect(await countAuditRows()).toBe(0);
  }

  it('AL-190 answers the loser of a double refresh with 500, family revoked', async () => {
    const { user, session } = await signedIn();
    await breakAuditPersistence();

    const responses = await startBehindUserLocks(
      [user.id],
      [() => refresh(api, session.rawToken), () => refresh(api, session.rawToken)],
    );

    expect(responses.map((res) => res.status).sort()).toEqual([200, 500]);
    await expectRefusedAndRevoked(
      responses.find((res) => res.status === 500),
      user.id,
    );
  });

  // Proves the request passed the first revocation check and lost at the claim.
  it('AL-191 does the same when another rotation commits mid-refresh', async () => {
    const { user, session } = await signedIn();
    await breakAuditPersistence();

    const { result: res, waitedForLock } = await commitChangeDuring(
      user.id,
      async (tx) => {
        const current = await tx.refreshToken.findUnique({
          where: { tokenHash: sha256(session.rawToken) },
        });
        const successor = await tx.refreshToken.create({
          data: {
            userId: user.id,
            tokenHash: sha256('synthetic-successor-token'),
            familyId: current.familyId,
            expiresAt: current.expiresAt,
          },
        });
        await tx.refreshToken.update({
          where: { id: current.id },
          data: { revokedAt: new Date(), replacedById: successor.id },
        });
      },
      () => refresh(api, session.rawToken),
    );

    expect(waitedForLock).toBe(true);
    await expectRefusedAndRevoked(res, user.id);
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(2);
  });
});
