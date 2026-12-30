import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, sessionCookies, CSRF_HEADER } from '../helpers/auth.js';
import {
  FOREIGN_ORIGIN,
  sha256,
  login,
  refresh,
  logout,
  me,
  accessCookie,
  refreshCookie,
  expectBothCookiesCleared,
  expectError,
  createFreshApi,
  restoreFreshApps,
} from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';
import { issueRefreshToken, revokeFamilyByToken } from '../../src/services/refreshToken.service.js';

/** Integration tests for POST /api/v1/auth/logout (Feature 04: AC8, AC9, AC11). */
describe('POST /api/v1/auth/logout', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  afterEach(async () => {
    await restoreFreshApps();
  });

  const SUCCESS_BODY = { success: true, message: 'Logout successful', data: null };

  async function startSession() {
    const user = await createUser();
    const session = await sessionCookies(user);
    return { user, ...session };
  }

  function activeInFamily(familyId) {
    return prisma.refreshToken.count({ where: { familyId, revokedAt: null } });
  }

  function expectLoggedOut(res) {
    expect(res.status).toBe(200);
    expect(res.body).toEqual(SUCCESS_BODY);
    expectBothCookiesCleared(res);
  }

  describe('revocation and cookie clearing (AC8)', () => {
    it('returns 200, clears both cookies and revokes the current family', async () => {
      const { refreshToken, familyId } = await startSession();

      const res = await logout(api, refreshToken);

      expectLoggedOut(res);
      expect(await activeInFamily(familyId)).toBe(0);
    });

    it('makes the logged-out refresh token unusable', async () => {
      const { refreshToken } = await startSession();
      expect((await logout(api, refreshToken)).status).toBe(200);

      const res = await refresh(api, refreshToken);

      expectError(res, 401, 'UNAUTHENTICATED');
    });

    it('revokes the successor too when logout presents an already-rotated token', async () => {
      const { refreshToken, familyId } = await startSession();
      const rotated = await refresh(api, refreshToken);
      expect(rotated.status).toBe(200);

      const res = await logout(api, refreshToken);

      expectLoggedOut(res);
      expect(await activeInFamily(familyId)).toBe(0);
      expectError(await refresh(api, refreshCookie(rotated).value), 401, 'UNAUTHENTICATED');
    });

    it("keeps the same user's other sessions and other users' sessions active", async () => {
      const user = await createUser();
      const current = await sessionCookies(user);
      const otherDevice = await sessionCookies(user);
      const stranger = await startSession();

      expectLoggedOut(await logout(api, current.refreshToken));

      expect(await activeInFamily(current.familyId)).toBe(0);
      expect(await activeInFamily(otherDevice.familyId)).toBe(1);
      expect(await activeInFamily(stranger.familyId)).toBe(1);
      expect((await refresh(api, otherDevice.refreshToken)).status).toBe(200);
    });

    it('revokes the family of a user who has since been deactivated', async () => {
      const { user, refreshToken, familyId } = await startSession();
      await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });

      const res = await logout(api, refreshToken);

      expectLoggedOut(res);
      expect(await activeInFamily(familyId)).toBe(0);
    });

    it('does not require a valid access token', async () => {
      const { refreshToken, familyId } = await startSession();

      const res = await api
        .post('/api/v1/auth/logout')
        .set(CSRF_HEADER)
        .set(
          'Cookie',
          `${config.ACCESS_COOKIE_NAME}=not-a-jwt; ${config.REFRESH_COOKIE_NAME}=${refreshToken}`,
        );

      expectLoggedOut(res);
      expect(await activeInFamily(familyId)).toBe(0);
    });

    it('leaves an already-issued access token valid until it expires', async () => {
      const { accessToken, refreshToken } = await startSession();
      expect((await logout(api, refreshToken)).status).toBe(200);

      const res = await me(api, accessToken);

      expect(res.status).toBe(200);
    });
  });

  describe('cookie attributes match those used when setting them (AC8)', () => {
    async function expectMatchingAttributes(targetApi) {
      const user = await createUser();
      const loggedIn = await login(targetApi, user.email);
      expect(loggedIn.status).toBe(200);

      const res = await logout(targetApi, refreshCookie(loggedIn).value);

      expectLoggedOut(res);
      for (const read of [accessCookie, refreshCookie]) {
        const set = read(loggedIn).attributes;
        const cleared = read(res).attributes;
        for (const name of ['path', 'httponly', 'samesite', 'secure', 'domain']) {
          expect(cleared[name]).toBe(set[name]);
        }
      }
    }

    it('matches under the default test configuration', async () => {
      await expectMatchingAttributes(api);
    });

    it('matches with Secure and SameSite=Lax', async () => {
      await expectMatchingAttributes(
        await createFreshApi({ COOKIE_SECURE: 'true', COOKIE_SAME_SITE: 'lax' }),
      );
    });
  });

  describe('idempotency (AC9)', () => {
    it('succeeds and clears cookies when no cookie is sent', async () => {
      const res = await logout(api);

      expectLoggedOut(res);
    });

    it('succeeds and clears cookies for an unknown token without touching other rows', async () => {
      const { familyId } = await startSession();

      const res = await logout(api, 'unknown-synthetic-refresh-token');

      expectLoggedOut(res);
      expect(await activeInFamily(familyId)).toBe(1);
    });

    it('succeeds and clears cookies for an expired token', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      const res = await logout(api, rawToken);

      expectLoggedOut(res);
    });

    it('succeeds and clears cookies for an already-revoked token', async () => {
      const { refreshToken } = await startSession();
      await revokeFamilyByToken(refreshToken);

      const res = await logout(api, refreshToken);

      expectLoggedOut(res);
    });

    it('succeeds when called repeatedly with the same token', async () => {
      const { refreshToken, familyId } = await startSession();

      expectLoggedOut(await logout(api, refreshToken));
      expectLoggedOut(await logout(api, refreshToken));
      expectLoggedOut(await logout(api));

      expect(await activeInFamily(familyId)).toBe(0);
    });

    it('ignores a refresh token sent in the body', async () => {
      const { refreshToken } = await startSession();

      const res = await api.post('/api/v1/auth/logout').set(CSRF_HEADER).send({ refreshToken });

      expectLoggedOut(res);
      const row = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(refreshToken) },
      });
      expect(row.revokedAt).toBeNull();
    });
  });

  describe('CSRF and origin checks (AC11)', () => {
    it('rejects a request without X-Requested-With and revokes nothing', async () => {
      const { refreshToken, familyId } = await startSession();

      const res = await api
        .post('/api/v1/auth/logout')
        .set('Cookie', `${config.REFRESH_COOKIE_NAME}=${refreshToken}`);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await activeInFamily(familyId)).toBe(1);
    });

    it('rejects a foreign Origin and revokes nothing', async () => {
      const { refreshToken, familyId } = await startSession();

      const res = await logout(api, refreshToken).set('Origin', FOREIGN_ORIGIN);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await activeInFamily(familyId)).toBe(1);
    });
  });
});
