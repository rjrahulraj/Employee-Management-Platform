import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import {
  PASSWORD,
  sha256,
  login,
  logout,
  refresh,
  me,
  refreshCookie,
  accessCookie,
  expectError,
} from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  countActiveTokens,
  seedSessions,
  uniqueEmail,
} from '../helpers/usersApi.js';
import { commitChangeDuring, startBehindUserLocks } from '../helpers/locks.js';
import {
  event,
  auditRows,
  countAuditRows,
  expectAuditEvents,
  startBehindWriteLock,
} from '../helpers/auditApi.js';
import { issueRefreshToken } from '../../src/services/refreshToken.service.js';
import { createApp } from '../../src/app.js';

/** Authentication events: AC1, AC2, AC3, AC4. */

let api;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
});

const signedIn = async (overrides = {}) => {
  const user = await createUser(overrides);
  const [session] = await seedSessions(user.id, 1);
  return { user, session };
};

const loginSuccess = (user) => event('LOGIN_SUCCESS', { actorId: user.id, entityId: user.id });
const loggedOut = (user) => event('LOGOUT', { actorId: user.id, entityId: user.id });
const reuse = (user) => event('REFRESH_TOKEN_REUSE', { entityId: user.id });
const countReuse = () => countAuditRows({ action: 'REFRESH_TOKEN_REUSE' });

describe('login', () => {
  it('AL-30 records LOGIN_SUCCESS for the signed-in user (AC1, AC2)', async () => {
    const user = await createUser();
    const before = Date.now();

    const res = await login(api, user.email);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await expectAuditEvents([loginSuccess(user)]);
    const [row] = await auditRows();
    expect(Math.abs(row.createdAt.getTime() - before)).toBeLessThan(5000);
  });

  it('AL-31 records one event for every successful login (AC1)', async () => {
    const user = await createUser();

    expect((await login(api, user.email)).status).toBe(200);
    expect((await login(api, user.email)).status).toBe(200);

    await expectAuditEvents([loginSuccess(user), loginSuccess(user)]);
  });

  it.each([
    ['an unknown email', async () => ({ email: uniqueEmail('nobody'), password: PASSWORD })],
    [
      'a wrong password',
      async () => ({ email: (await createUser()).email, password: 'Synthetic-Wrong-Pass-1!' }),
    ],
    [
      'an inactive account',
      async () => ({
        email: (await createUser({ status: 'INACTIVE' })).email,
        password: PASSWORD,
      }),
    ],
  ])(
    'AL-32 records an anonymous LOGIN_FAILED for %s, without the email (AC3, AC4)',
    async (_label, arrange) => {
      const { email, password } = await arrange();

      const res = await login(api, email, password);

      expectError(res, 401, 'INVALID_CREDENTIALS');
      await expectAuditEvents([event('LOGIN_FAILED')]);
      const stored = JSON.stringify(await auditRows());
      expect(stored).not.toContain(email);
      expect(stored).not.toContain(password);
    },
  );

  it('AL-33 records every failed attempt (AC1)', async () => {
    const user = await createUser();

    for (let attempt = 0; attempt < 3; attempt += 1) {
      expectError(
        await login(api, user.email, 'Synthetic-Wrong-Pass-1!'),
        401,
        'INVALID_CREDENTIALS',
      );
    }

    await expectAuditEvents(Array.from({ length: 3 }, () => event('LOGIN_FAILED')));
  });

  it('AL-34 records only LOGIN_FAILED when the account is deactivated mid-login (AC2)', async () => {
    const user = await createUser();

    const { result: res, waitedForLock } = await commitChangeDuring(
      user.id,
      (tx) => tx.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } }),
      () => login(api, user.email),
    );

    expectError(res, 401, 'INVALID_CREDENTIALS');
    await expectAuditEvents([event('LOGIN_FAILED')]);
    expect(waitedForLock).toBe(true);
  });
});

describe('logout', () => {
  it('AL-35 records LOGOUT for the owner of the refresh token (AC1, AC2)', async () => {
    const { user, session } = await signedIn();

    const res = await logout(api, session.rawToken);

    expect(res.status).toBe(200);
    await expectAuditEvents([loggedOut(user)]);
  });

  it.each([
    ['there is no cookie', async () => undefined],
    ['the token is unknown', async () => 'synthetic-unknown-refresh-token'],
    [
      'the session was revoked earlier',
      async () => {
        const { user, session } = await signedIn();
        await prisma.refreshToken.updateMany({
          where: { userId: user.id },
          data: { revokedAt: new Date() },
        });
        return session.rawToken;
      },
    ],
  ])('AL-36 records nothing when %s (AC1)', async (_label, arrange) => {
    const token = await arrange();

    const res = await logout(api, token);

    expect(res.status).toBe(200);
    await expectAuditEvents([]);
  });

  it('AL-37 records one LOGOUT when the same session is logged out twice (AC1)', async () => {
    const { user, session } = await signedIn();

    expect((await logout(api, session.rawToken)).status).toBe(200);
    expect((await logout(api, session.rawToken)).status).toBe(200);

    await expectAuditEvents([loggedOut(user)]);
  });

  it('AL-38 records LOGOUT when a rotated token revokes a still active session (AC1)', async () => {
    const { user, session } = await signedIn();
    expect((await refresh(api, session.rawToken)).status).toBe(200);

    const res = await logout(api, session.rawToken);

    expect(res.status).toBe(200);
    expect(await countActiveTokens(user.id)).toBe(0);
    await expectAuditEvents([loggedOut(user)]);
  });

  it('AL-39 records one LOGOUT for two simultaneous logouts (AC1)', async () => {
    const { user, session } = await signedIn();

    const { responses, waiters } = await startBehindWriteLock('refresh_tokens', [
      () => logout(api, session.rawToken),
      () => logout(api, session.rawToken),
    ]);

    expect(responses.map((res) => res.status)).toEqual([200, 200]);
    expect(waiters).toBeGreaterThanOrEqual(2);
    await expectAuditEvents([loggedOut(user)]);
  });
});

describe('refresh-token reuse', () => {
  it('AL-40 records an anonymous FAILURE naming the token owner (AC1, AC3)', async () => {
    const { user, session } = await signedIn();
    expect((await refresh(api, session.rawToken)).status).toBe(200);

    const res = await refresh(api, session.rawToken);

    expectError(res, 401, 'UNAUTHENTICATED');
    // Existing behaviour: the whole family is revoked.
    expect(await countActiveTokens(user.id)).toBe(0);
    await expectAuditEvents([reuse(user)]);
    expect(JSON.stringify(await auditRows())).not.toContain(session.rawToken);
    expect(JSON.stringify(await auditRows())).not.toContain(sha256(session.rawToken));
  });

  it('AL-41 records every replay of a rotated token (AC1)', async () => {
    const { user, session } = await signedIn();
    expect((await refresh(api, session.rawToken)).status).toBe(200);

    expectError(await refresh(api, session.rawToken), 401, 'UNAUTHENTICATED');
    expectError(await refresh(api, session.rawToken), 401, 'UNAUTHENTICATED');

    await expectAuditEvents([reuse(user), reuse(user)]);
  });

  it('AL-42 records a replay of a rotated token even after logout (AC1)', async () => {
    const { user, session } = await signedIn();
    const rotated = await refresh(api, session.rawToken);
    expect((await logout(api, refreshCookie(rotated).value)).status).toBe(200);

    expectError(await refresh(api, session.rawToken), 401, 'UNAUTHENTICATED');

    await expectAuditEvents([loggedOut(user), reuse(user)]);
  });

  it('AL-43 records nothing for a successful refresh or reading the current user (AC1)', async () => {
    const { session } = await signedIn();

    const res = await refresh(api, session.rawToken);

    expect(res.status).toBe(200);
    expect((await me(api, accessCookie(res).value)).status).toBe(200);
    await expectAuditEvents([]);
  });

  it.each([
    ['there is no cookie', async () => undefined],
    ['the token is unknown', async () => 'synthetic-unknown-refresh-token'],
    [
      'the rotated token has expired',
      async () => {
        const user = await createUser();
        const { rawToken } = await issueRefreshToken(user.id);
        expect((await refresh(api, rawToken)).status).toBe(200);
        await prisma.refreshToken.update({
          where: { tokenHash: sha256(rawToken) },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });
        return rawToken;
      },
    ],
    [
      'the token was revoked by logout without rotation',
      async () => {
        const { session } = await signedIn();
        expect((await logout(api, session.rawToken)).status).toBe(200);
        return session.rawToken;
      },
    ],
    [
      'the token was revoked by deactivation',
      async () => {
        const { user, session } = await signedIn();
        const users = usersClient(api, await createAdminSession());
        expect((await users.setStatus(user.id, { isActive: false })).status).toBe(200);
        return session.rawToken;
      },
    ],
    [
      'the user is inactive but the token was never rotated',
      async () => {
        const { user, session } = await signedIn();
        await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });
        return session.rawToken;
      },
    ],
  ])('AL-44 records no reuse when %s (AC1)', async (_label, arrange) => {
    const token = await arrange();

    const res = await refresh(api, token);

    expectError(res, 401, 'UNAUTHENTICATED');
    expect(await countReuse()).toBe(0);
  });

  it('AL-45 records nothing for a successor revoked by reuse detection (AC1)', async () => {
    const { user, session } = await signedIn();
    const rotated = await refresh(api, session.rawToken);
    expectError(await refresh(api, session.rawToken), 401, 'UNAUTHENTICATED');

    // The successor was revoked, but never rotated.
    expectError(await refresh(api, refreshCookie(rotated).value), 401, 'UNAUTHENTICATED');

    await expectAuditEvents([reuse(user)]);
  });

  it('AL-46 records exactly one event for a double refresh (AC1)', async () => {
    const { user, session } = await signedIn();

    const responses = await startBehindUserLocks(
      [user.id],
      [() => refresh(api, session.rawToken), () => refresh(api, session.rawToken)],
    );

    expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
    await expectAuditEvents([reuse(user)]);
  });

  it('AL-47 records the reuse when a rotation commits first mid-refresh (AC1)', async () => {
    const { user, session } = await signedIn();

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

    expectError(res, 401, 'UNAUTHENTICATED');
    await expectAuditEvents([reuse(user)]);
    expect(waitedForLock).toBe(true);
  });

  it('AL-48 records nothing when a revocation without rotation wins mid-refresh (AC1)', async () => {
    const { user, session } = await signedIn();

    const { result: res, waitedForLock } = await commitChangeDuring(
      user.id,
      (tx) =>
        tx.refreshToken.updateMany({
          where: { userId: user.id },
          data: { revokedAt: new Date() },
        }),
      () => refresh(api, session.rawToken),
    );

    expectError(res, 401, 'UNAUTHENTICATED');
    await expectAuditEvents([]);
    expect(waitedForLock).toBe(true);
  });
});
