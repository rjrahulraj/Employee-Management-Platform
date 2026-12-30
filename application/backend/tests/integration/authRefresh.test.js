import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, sessionCookies, CSRF_HEADER } from '../helpers/auth.js';
import {
  ALLOWED_ORIGIN,
  FOREIGN_ORIGIN,
  sha256,
  login,
  refresh,
  me,
  accessCookie,
  refreshCookie,
  issuedCookieNames,
  expectError,
  withoutRequestId,
  createFreshApi,
  restoreFreshApps,
} from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';
import { verifyAccessToken } from '../../src/utils/token.js';
import { issueRefreshToken, revokeFamilyByToken } from '../../src/services/refreshToken.service.js';

/** Integration tests for POST /api/v1/auth/refresh (Feature 04: AC4-AC7, AC11). */
describe('POST /api/v1/auth/refresh', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  afterEach(async () => {
    await restoreFreshApps();
  });

  async function startSession(userOverrides = {}) {
    const user = await createUser(userOverrides);
    const session = await sessionCookies(user);
    return { user, ...session };
  }

  function findByRaw(raw) {
    return prisma.refreshToken.findUnique({ where: { tokenHash: sha256(raw) } });
  }

  function activeInFamily(familyId) {
    return prisma.refreshToken.count({ where: { familyId, revokedAt: null } });
  }

  describe('successful rotation (AC4)', () => {
    it('returns 200 with a null data body', async () => {
      const { refreshToken } = await startSession();

      const res = await refresh(api, refreshToken);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ success: true, message: 'Token refreshed', data: null });
    });

    it('sets a new valid access cookie and a different refresh cookie', async () => {
      const { user, refreshToken } = await startSession();

      const res = await refresh(api, refreshToken);

      expect(res.status).toBe(200);
      const payload = await verifyAccessToken(accessCookie(res).value);
      expect(payload.sub).toBe(user.id);
      expect(refreshCookie(res).value).not.toBe('');
      expect(refreshCookie(res).value).not.toBe(refreshToken);
    });

    it('sets the rotated cookies with the required attributes', async () => {
      const { refreshToken } = await startSession();

      const res = await refresh(api, refreshToken);

      expect(res.status).toBe(200);
      const expected = [
        [accessCookie(res), '/'],
        [refreshCookie(res), '/api/v1/auth'],
      ];
      for (const [cookie, path] of expected) {
        expect(cookie.attributes.path).toBe(path);
        expect(cookie.attributes.httponly).toBe(true);
        expect(cookie.attributes.samesite.toLowerCase()).toBe(config.COOKIE_SAME_SITE);
        expect(Boolean(cookie.attributes.secure)).toBe(config.COOKIE_SECURE);
        expect(cookie.attributes.domain).toBeUndefined();
      }
    });

    it('revokes the old token and links it to a successor in the same family', async () => {
      const { refreshToken, familyId } = await startSession();

      const res = await refresh(api, refreshToken);

      expect(res.status).toBe(200);
      const successorRaw = refreshCookie(res).value;
      const previous = await findByRaw(refreshToken);
      const successor = await findByRaw(successorRaw);
      expect(previous.revokedAt).not.toBeNull();
      expect(previous.replacedById).toBe(successor.id);
      expect(successor).toMatchObject({ familyId, revokedAt: null });
      expect(await activeInFamily(familyId)).toBe(1);
      expect(JSON.stringify(await prisma.refreshToken.findMany())).not.toContain(successorRaw);
    });

    it("keeps the family's absolute expiry and aligns the cookie Max-Age to it", async () => {
      const user = await createUser();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      const { rawToken } = await issueRefreshToken(user.id, { expiresAt });

      const res = await refresh(api, rawToken);

      expect(res.status).toBe(200);
      const successor = await findByRaw(refreshCookie(res).value);
      expect(successor.expiresAt.getTime()).toBe(expiresAt.getTime());
      const maxAge = Number(refreshCookie(res).attributes['max-age']);
      expect(maxAge).toBeGreaterThan(3590);
      expect(maxAge).toBeLessThanOrEqual(3600);
    });

    it('works end to end: login, refresh twice, then call /me', async () => {
      const user = await createUser();
      const loggedIn = await login(api, user.email);
      expect(loggedIn.status).toBe(200);

      const first = await refresh(api, refreshCookie(loggedIn).value);
      expect(first.status).toBe(200);
      const second = await refresh(api, refreshCookie(first).value);
      expect(second.status).toBe(200);

      const current = await me(api, accessCookie(second).value);
      expect(current.status).toBe(200);
      expect(current.body.data.id).toBe(user.id);
    });
  });

  describe('every failure returns the same 401 UNAUTHENTICATED (AC5)', () => {
    const failures = {
      'a missing cookie': async () => undefined,
      'an unknown token': async () => 'unknown-synthetic-refresh-token',
      'an expired token': async () => {
        const user = await createUser();
        const expiresAt = new Date(Date.now() - 1000);
        return (await issueRefreshToken(user.id, { expiresAt })).rawToken;
      },
      'a revoked token': async () => {
        const { refreshToken } = await startSession();
        await revokeFamilyByToken(refreshToken);
        return refreshToken;
      },
      'a reused token': async () => {
        const { refreshToken } = await startSession();
        expect((await refresh(api, refreshToken)).status).toBe(200);
        return refreshToken;
      },
      'an inactive user': async () => (await startSession({ status: 'INACTIVE' })).refreshToken,
    };

    it.each(Object.keys(failures))('rejects %s without issuing tokens', async (label) => {
      const token = await failures[label]();
      const rowsBefore = await prisma.refreshToken.count();

      const res = await refresh(api, token);

      expectError(res, 401, 'UNAUTHENTICATED');
      expect(issuedCookieNames(res)).toEqual([]);
      expect(await prisma.refreshToken.count()).toBe(rowsBefore);
    });

    it('returns bodies that are identical apart from requestId', async () => {
      const bodies = [];
      for (const arrange of Object.values(failures)) {
        const res = await refresh(api, await arrange());
        expectError(res, 401, 'UNAUTHENTICATED');
        bodies.push(withoutRequestId(res.body));
      }

      for (const body of bodies) {
        expect(body).toEqual(bodies[0]);
      }
    });

    it('does not accept the refresh token from the body, query string or a header', async () => {
      const { refreshToken } = await startSession();

      const res = await api
        .post(`/api/v1/auth/refresh?refreshToken=${refreshToken}`)
        .set(CSRF_HEADER)
        .set('Authorization', `Bearer ${refreshToken}`)
        .send({ refreshToken });

      expectError(res, 401, 'UNAUTHENTICATED');
      expect((await findByRaw(refreshToken)).revokedAt).toBeNull();
    });
  });

  describe('reuse detection (AC5, AC6)', () => {
    it('revokes the whole family when a rotated token is presented again', async () => {
      const { refreshToken, familyId } = await startSession();
      const rotated = await refresh(api, refreshToken);
      expect(rotated.status).toBe(200);

      const reuse = await refresh(api, refreshToken);

      expectError(reuse, 401, 'UNAUTHENTICATED');
      expect(await activeInFamily(familyId)).toBe(0);
      const successor = await refresh(api, refreshCookie(rotated).value);
      expectError(successor, 401, 'UNAUTHENTICATED');
    });

    it("leaves the user's other sessions active", async () => {
      const user = await createUser();
      const compromised = await sessionCookies(user);
      const other = await sessionCookies(user);
      expect((await refresh(api, compromised.refreshToken)).status).toBe(200);

      await refresh(api, compromised.refreshToken);

      expect(await activeInFamily(compromised.familyId)).toBe(0);
      expect((await refresh(api, other.refreshToken)).status).toBe(200);
    });
  });

  describe('account state changes after login', () => {
    it('rejects and revokes the family when the user is deactivated after login', async () => {
      const user = await createUser();
      const loggedIn = await login(api, user.email);
      expect(loggedIn.status).toBe(200);
      await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });

      const res = await refresh(api, refreshCookie(loggedIn).value);

      expectError(res, 401, 'UNAUTHENTICATED');
      expect(await prisma.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
    });

    it('rejects the refresh token of a deleted user', async () => {
      const { user, refreshToken } = await startSession();
      // The FK is onDelete: Restrict, so token rows must be removed with the user.
      await prisma.refreshToken.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });

      const res = await refresh(api, refreshToken);

      expectError(res, 401, 'UNAUTHENTICATED');
    });
  });

  describe('concurrent refresh (AC7)', () => {
    it.each([2, 5])(
      '%i simultaneous requests yield at most one 200 and leave no active token',
      async (count) => {
        const { refreshToken, familyId } = await startSession();

        const responses = await Promise.all(
          Array.from({ length: count }, () => refresh(api, refreshToken)),
        );

        const succeeded = responses.filter((res) => res.status === 200);
        expect(succeeded.length).toBeLessThanOrEqual(1);
        for (const res of responses.filter((item) => item.status !== 200)) {
          expectError(res, 401, 'UNAUTHENTICATED');
        }
        // Every run has at least one loser, and a loser revokes the whole family,
        // including the winner's successor (spec 03: strict reuse handling).
        expect(await activeInFamily(familyId)).toBe(0);
      },
    );
  });

  describe('CSRF and origin checks (AC11)', () => {
    it('rejects a request without X-Requested-With and does not rotate', async () => {
      const { refreshToken } = await startSession();

      const res = await api
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${config.REFRESH_COOKIE_NAME}=${refreshToken}`);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await findByRaw(refreshToken)).revokedAt).toBeNull();
      expect(await prisma.refreshToken.count()).toBe(1);
    });

    it('rejects a foreign Origin and does not rotate', async () => {
      const { refreshToken } = await startSession();

      const res = await refresh(api, refreshToken).set('Origin', FOREIGN_ORIGIN);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await findByRaw(refreshToken)).revokedAt).toBeNull();
      expect(await prisma.refreshToken.count()).toBe(1);
    });

    it('does not revoke a family when a rotated token arrives from a foreign Origin', async () => {
      const { refreshToken, familyId } = await startSession();
      expect((await refresh(api, refreshToken)).status).toBe(200);

      const res = await refresh(api, refreshToken).set('Origin', FOREIGN_ORIGIN);

      expectError(res, 403, 'FORBIDDEN');
      expect(await activeInFamily(familyId)).toBe(1);
    });

    it('allows a configured Origin', async () => {
      const freshApi = await createFreshApi({ CORS_ORIGINS: ALLOWED_ORIGIN });
      const { refreshToken } = await startSession();

      const res = await refresh(freshApi, refreshToken).set('Origin', ALLOWED_ORIGIN);

      expect(res.status).toBe(200);
    });
  });
});
