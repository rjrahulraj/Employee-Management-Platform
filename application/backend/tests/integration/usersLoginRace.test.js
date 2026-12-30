import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import {
  login,
  sha256,
  accessCookie,
  refreshCookie,
  issuedCookieNames,
  expectError,
  withoutRequestId,
} from '../helpers/authApi.js';
import { countActiveTokens, seedSessions, uniqueEmail } from '../helpers/usersApi.js';
import { commitChangeDuring } from '../helpers/locks.js';
import { createApp } from '../../src/app.js';

/**
 * A login that overlaps a deactivation or role change must not leave a session
 * based on the account as it was before: FR11, AC10.
 *
 * The change is held uncommitted under the user's session lock, so the login
 * reads the old account state and passes its password check before the commit.
 * The overlap is forced and asserted; nothing depends on timing.
 */
const NOT_OVERLAPPED =
  'login did not wait for the session lock, so it was not ordered after the change';

/** What the user-management service does for a change that affects access. */
function changeAndRevoke(userId, data) {
  return async (tx) => {
    await tx.user.update({ where: { id: userId }, data });
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  };
}

describe('login racing an account change (FR11, AC10)', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  it('is refused like any bad login when the account is deactivated meanwhile', async () => {
    const target = await createUser();
    await seedSessions(target.id, 1);

    const { result: res, waitedForLock } = await commitChangeDuring(
      target.id,
      changeAndRevoke(target.id, { status: 'INACTIVE' }),
      () => login(api, target.email),
    );

    expectError(res, 401, 'INVALID_CREDENTIALS');
    const unknownAccount = await login(api, uniqueEmail('unknown'));
    expect(withoutRequestId(res.body)).toEqual(withoutRequestId(unknownAccount.body));
    expect(issuedCookieNames(res)).toEqual([]);
    expect(await countActiveTokens(target.id)).toBe(0);
    expect(waitedForLock, NOT_OVERLAPPED).toBe(true);
  });

  // Prisma ends a transaction after 5 s by default, which a login queued behind
  // other work can exceed during a burst.
  it('still signs in when the wait for the session lock exceeds 5 seconds', async () => {
    const target = await createUser();

    const { result: res, waitedForLock } = await commitChangeDuring(
      target.id,
      async () => {},
      () => login(api, target.email),
      { holdMs: 5500 },
    );

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await countActiveTokens(target.id)).toBe(1);
    expect(waitedForLock, NOT_OVERLAPPED).toBe(true);
  });

  it.each([
    ['promoted to ADMIN', 'HR', 'ADMIN'],
    ['demoted to HR', 'ADMIN', 'HR'],
  ])(
    'starts a session for the new role when the user is %s meanwhile',
    async (_label, oldRole, newRole) => {
      const target = await createUser({ role: oldRole });
      await seedSessions(target.id, 1);

      const {
        result: res,
        waitedForLock,
        tokenIdsAtCommit,
      } = await commitChangeDuring(target.id, changeAndRevoke(target.id, { role: newRole }), () =>
        login(api, target.email),
      );

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.user).toEqual({ id: target.id, email: target.email, role: newRole });
      expect(accessCookie(res)?.value).toBeTruthy();
      expect(refreshCookie(res)?.value).toBeTruthy();

      // Only the session from this login is active, and it did not exist yet
      // when the change was committed.
      const active = await prisma.refreshToken.findMany({
        where: { userId: target.id, revokedAt: null },
      });
      expect(active).toHaveLength(1);
      expect(active[0].tokenHash).toBe(sha256(refreshCookie(res).value));
      expect(tokenIdsAtCommit).not.toContain(active[0].id);
      expect(waitedForLock, NOT_OVERLAPPED).toBe(true);
    },
  );
});
