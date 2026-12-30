import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, sessionCookies, CSRF_HEADER } from '../helpers/auth.js';
import {
  PASSWORD,
  sha256,
  login,
  refresh,
  logout,
  me,
  expectError,
  createFreshApi,
  restoreFreshApps,
} from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';

/**
 * Rate limiting on login and refresh (Feature 04: FR11, AC11). Counters are
 * per app instance, so every test builds its own app.
 */
describe('auth rate limiting', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  afterEach(async () => {
    vi.useRealTimers();
    await restoreFreshApps();
  });

  // An empty body and a missing cookie are the cheapest requests that still count.
  const badLogin = (target) => target.post('/api/v1/auth/login').set(CSRF_HEADER).send({});

  async function send(times, makeRequest, expectedStatus) {
    for (let i = 0; i < times; i += 1) {
      const res = await makeRequest();
      expect(res.status, `request ${i + 1} of ${times}`).toBe(expectedStatus);
    }
  }

  describe('login: 10 requests per window by default', () => {
    it('allows 10 and answers the 11th with 429 RATE_LIMIT_EXCEEDED', async () => {
      await send(10, () => badLogin(api), 400);

      const res = await badLogin(api);

      expectError(res, 429, 'RATE_LIMIT_EXCEEDED');
      expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
    });

    it('blocks even correct credentials once exhausted, creating no session', async () => {
      const user = await createUser();
      await send(10, () => login(api, user.email, 'Wrong-Synthetic-Pass-9!'), 401);

      const res = await login(api, user.email, PASSWORD);

      expectError(res, 429, 'RATE_LIMIT_EXCEEDED');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await prisma.refreshToken.count()).toBe(0);
    });

    it('counts successful logins too', async () => {
      const user = await createUser();
      await send(10, () => login(api, user.email), 200);

      const res = await login(api, user.email);

      expectError(res, 429, 'RATE_LIMIT_EXCEEDED');
    });
  });

  describe('refresh: 30 requests per window by default', () => {
    it('allows 30 and answers the 31st with 429 without rotating', async () => {
      const user = await createUser();
      const { refreshToken } = await sessionCookies(user);
      await send(30, () => refresh(api), 401);

      const res = await refresh(api, refreshToken);

      expectError(res, 429, 'RATE_LIMIT_EXCEEDED');
      expect(res.headers['set-cookie']).toBeUndefined();
      const row = await prisma.refreshToken.findUnique({
        where: { tokenHash: sha256(refreshToken) },
      });
      expect(row.revokedAt).toBeNull();
    });
  });

  describe('counter isolation', () => {
    it('keeps login and refresh counters separate', async () => {
      await send(10, () => badLogin(api), 400);
      expect((await badLogin(api)).status).toBe(429);

      const res = await refresh(api);

      expect(res.status).toBe(401);
    });

    it('gives each createApp() call independent counters', async () => {
      await send(10, () => badLogin(api), 400);
      expect((await badLogin(api)).status).toBe(429);

      const res = await badLogin(request(createApp()));

      expect(res.status).toBe(400);
    });

    it('limits each client IP separately', async () => {
      const proxied = await createFreshApi({ TRUST_PROXY: '1', LOGIN_RATE_LIMIT_MAX: '2' });
      const from = (ip) => badLogin(proxied).set('X-Forwarded-For', ip);
      await send(2, () => from('203.0.113.10'), 400);
      expect((await from('203.0.113.10')).status).toBe(429);

      const res = await from('203.0.113.11');

      expect(res.status).toBe(400);
    });
  });

  describe('logout and /me are not limited', () => {
    it('still serves logout and /me after login and refresh are exhausted', async () => {
      const freshApi = await createFreshApi({
        LOGIN_RATE_LIMIT_MAX: '1',
        REFRESH_RATE_LIMIT_MAX: '1',
      });
      const user = await createUser();
      const { accessToken, refreshToken } = await sessionCookies(user);
      await badLogin(freshApi);
      await refresh(freshApi);
      expect((await badLogin(freshApi)).status).toBe(429);
      expect((await refresh(freshApi)).status).toBe(429);

      expect((await me(freshApi, accessToken)).status).toBe(200);
      expect((await logout(freshApi, refreshToken)).status).toBe(200);
    });

    it('serves more than 30 logout and /me requests in one window', async () => {
      await send(31, () => logout(api), 200);
      await send(31, () => me(api), 401);
    });
  });

  describe('environment configuration', () => {
    it('applies LOGIN_RATE_LIMIT_MAX and REFRESH_RATE_LIMIT_MAX', async () => {
      const freshApi = await createFreshApi({
        LOGIN_RATE_LIMIT_MAX: '2',
        REFRESH_RATE_LIMIT_MAX: '3',
      });

      await send(2, () => badLogin(freshApi), 400);
      expect((await badLogin(freshApi)).status).toBe(429);
      await send(3, () => refresh(freshApi), 401);
      expect((await refresh(freshApi)).status).toBe(429);
    });
  });

  describe('window reset', () => {
    const MINUTE = 60 * 1000;
    const START = new Date('2030-01-01T00:00:00.000Z').getTime();

    // Only Date is faked: sockets and database I/O keep their real timers.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(START);
    });

    it('uses a 15-minute window by default', async () => {
      await send(10, () => badLogin(api), 400);

      vi.setSystemTime(START + 14 * MINUTE);
      expect((await badLogin(api)).status).toBe(429);

      vi.setSystemTime(START + 15 * MINUTE + 1000);
      expect((await badLogin(api)).status).toBe(400);
    });

    it('applies AUTH_RATE_LIMIT_WINDOW_MINUTES to login and refresh', async () => {
      const freshApi = await createFreshApi({
        AUTH_RATE_LIMIT_WINDOW_MINUTES: '1',
        LOGIN_RATE_LIMIT_MAX: '1',
        REFRESH_RATE_LIMIT_MAX: '1',
      });
      await send(1, () => badLogin(freshApi), 400);
      await send(1, () => refresh(freshApi), 401);
      expect((await badLogin(freshApi)).status).toBe(429);
      expect((await refresh(freshApi)).status).toBe(429);

      vi.setSystemTime(START + MINUTE + 1000);

      expect((await badLogin(freshApi)).status).toBe(400);
      expect((await refresh(freshApi)).status).toBe(401);
    });
  });
});
