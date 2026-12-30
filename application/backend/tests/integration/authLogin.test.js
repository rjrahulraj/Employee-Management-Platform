import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, CSRF_HEADER } from '../helpers/auth.js';
import {
  PASSWORD,
  ALLOWED_ORIGIN,
  FOREIGN_ORIGIN,
  sha256,
  login,
  accessCookie,
  refreshCookie,
  expectError,
  withoutRequestId,
  createFreshApi,
  restoreFreshApps,
} from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';
import { verifyAccessToken } from '../../src/utils/token.js';

/** Integration tests for POST /api/v1/auth/login (Feature 04: AC1-AC3, AC11). */
describe('POST /api/v1/auth/login', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    // A new app per test gives each test its own rate-limit counters.
    api = request(createApp());
  });

  afterEach(async () => {
    await restoreFreshApps();
  });

  async function expectNoSession(res) {
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await prisma.refreshToken.count()).toBe(0);
  }

  describe('success (AC1)', () => {
    it.each(['ADMIN', 'HR'])('returns 200 with exactly the public user for %s', async (role) => {
      const user = await createUser({ role });

      const res = await login(api, user.email);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        message: 'Login successful',
        data: { user: { id: user.id, email: user.email, role } },
      });
    });

    it('sets an access cookie holding a valid token for the user', async () => {
      const user = await createUser();

      const res = await login(api, user.email);

      expect(res.status).toBe(200);
      const payload = await verifyAccessToken(accessCookie(res).value);
      expect(payload.sub).toBe(user.id);
    });

    it('sets the access cookie with HttpOnly, SameSite, path, Max-Age and no Domain', async () => {
      const user = await createUser();

      const res = await login(api, user.email);

      const { attributes } = accessCookie(res);
      expect(attributes.httponly).toBe(true);
      expect(attributes.samesite.toLowerCase()).toBe(config.COOKIE_SAME_SITE);
      expect(Boolean(attributes.secure)).toBe(config.COOKIE_SECURE);
      expect(attributes.path).toBe('/');
      expect(Number(attributes['max-age'])).toBe(15 * 60);
      expect(attributes.domain).toBeUndefined();
    });

    it('sets the refresh cookie with HttpOnly, SameSite, auth path and 7-day Max-Age', async () => {
      const user = await createUser();

      const res = await login(api, user.email);

      const { attributes } = refreshCookie(res);
      const sevenDays = 7 * 24 * 60 * 60;
      expect(attributes.httponly).toBe(true);
      expect(attributes.samesite.toLowerCase()).toBe(config.COOKIE_SAME_SITE);
      expect(Boolean(attributes.secure)).toBe(config.COOKIE_SECURE);
      expect(attributes.path).toBe('/api/v1/auth');
      expect(Number(attributes['max-age'])).toBeGreaterThan(sevenDays - 10);
      expect(Number(attributes['max-age'])).toBeLessThanOrEqual(sevenDays);
      expect(attributes.domain).toBeUndefined();
    });

    it('marks both cookies Secure and applies SameSite=Lax when configured', async () => {
      const freshApi = await createFreshApi({ COOKIE_SECURE: 'true', COOKIE_SAME_SITE: 'lax' });
      const user = await createUser();

      const res = await login(freshApi, user.email);

      expect(res.status).toBe(200);
      for (const cookie of [accessCookie(res), refreshCookie(res)]) {
        expect(cookie.attributes.secure).toBe(true);
        expect(cookie.attributes.samesite).toBe('Lax');
      }
    });

    it('persists only the SHA-256 hash of the refresh token', async () => {
      const user = await createUser();

      const res = await login(api, user.email);

      expect(res.status).toBe(200);
      const raw = refreshCookie(res).value;
      const rows = await prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ userId: user.id, tokenHash: sha256(raw), revokedAt: null });
      expect(JSON.stringify(rows)).not.toContain(raw);
    });

    it('starts an independent token family on each login', async () => {
      const user = await createUser();

      const first = await login(api, user.email);
      const second = await login(api, user.email);

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      const rows = await prisma.refreshToken.findMany({ where: { userId: user.id } });
      expect(rows).toHaveLength(2);
      expect(new Set(rows.map((row) => row.familyId)).size).toBe(2);
      expect(rows.every((row) => row.revokedAt === null)).toBe(true);
    });

    it('trims and lowercases the email before looking the user up', async () => {
      const user = await createUser();

      const res = await login(api, `  ${user.email.toUpperCase()}  `);

      expect(res.status).toBe(200);
      expect(res.body.data.user.email).toBe(user.email);
    });

    it('ignores extra body fields such as role and status', async () => {
      const user = await createUser({ role: 'HR' });

      const res = await api
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .send({ email: user.email, password: PASSWORD, role: 'ADMIN', status: 'INACTIVE' });

      expect(res.status).toBe(200);
      expect(res.body.data.user.role).toBe('HR');
      const stored = await prisma.user.findUnique({ where: { id: user.id } });
      expect(stored).toMatchObject({ role: 'HR', status: 'ACTIVE' });
    });
  });

  describe('invalid credentials and inactive accounts (AC2, AC3)', () => {
    it('rejects a wrong password with 401 INVALID_CREDENTIALS and no session', async () => {
      const user = await createUser();

      const res = await login(api, user.email, 'Wrong-Synthetic-Pass-9!');

      expectError(res, 401, 'INVALID_CREDENTIALS');
      await expectNoSession(res);
    });

    it('rejects an unknown email with 401 INVALID_CREDENTIALS and no session', async () => {
      const res = await login(api, 'nobody@example.com');

      expectError(res, 401, 'INVALID_CREDENTIALS');
      await expectNoSession(res);
    });

    it('rejects an inactive account even with the correct password', async () => {
      const user = await createUser({ status: 'INACTIVE' });

      const res = await login(api, user.email);

      expectError(res, 401, 'INVALID_CREDENTIALS');
      await expectNoSession(res);
    });

    it('rejects a deleted account', async () => {
      const user = await createUser();
      await prisma.user.delete({ where: { id: user.id } });

      const res = await login(api, user.email);

      expectError(res, 401, 'INVALID_CREDENTIALS');
      await expectNoSession(res);
    });

    it('returns identical bodies for wrong password, unknown email and inactive account', async () => {
      const active = await createUser();
      const inactive = await createUser({ status: 'INACTIVE' });

      const responses = [
        await login(api, active.email, 'Wrong-Synthetic-Pass-9!'),
        await login(api, 'nobody@example.com'),
        await login(api, inactive.email),
        await login(api, inactive.email, 'Wrong-Synthetic-Pass-9!'),
      ];

      for (const res of responses) {
        expectError(res, 401, 'INVALID_CREDENTIALS');
        expect(withoutRequestId(res.body)).toEqual(withoutRequestId(responses[0].body));
      }
    });
  });

  describe('input validation', () => {
    it.each([
      ['an empty object', {}],
      ['a missing email', { password: PASSWORD }],
      ['a missing password', { email: 'user@example.com' }],
      ['an empty email', { email: '', password: PASSWORD }],
      ['an empty password', { email: 'user@example.com', password: '' }],
      ['a malformed email', { email: 'not-an-email', password: PASSWORD }],
      ['a numeric email', { email: 12345, password: PASSWORD }],
      ['a numeric password', { email: 'user@example.com', password: 12345 }],
      ['an object as email', { email: { contains: '@' }, password: PASSWORD }],
      ['a null password', { email: 'user@example.com', password: null }],
      ['an email over 254 characters', { email: `${'a'.repeat(243)}@example.com`, password: 'x' }],
      ['a password over 128 characters', { email: 'user@example.com', password: 'a'.repeat(129) }],
      ['a JSON array', []],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_label, body) => {
      const res = await api.post('/api/v1/auth/login').set(CSRF_HEADER).send(body);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectNoSession(res);
    });

    it('rejects a request with no body', async () => {
      const res = await api.post('/api/v1/auth/login').set(CSRF_HEADER);

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it('rejects a non-JSON content type', async () => {
      const res = await api
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .set('Content-Type', 'text/plain')
        .send('email=user@example.com');

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it('rejects malformed JSON with 400 VALIDATION_ERROR', async () => {
      const res = await api
        .post('/api/v1/auth/login')
        .set(CSRF_HEADER)
        .set('Content-Type', 'application/json')
        .send('{"email": "user@example.com",');

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it('lists the failing field and does not echo the submitted password', async () => {
      const res = await login(api, 'not-an-email', 'Echo-Check-Synthetic-1!');

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((detail) => detail.field.includes('email'))).toBe(true);
      expect(JSON.stringify(res.body)).not.toContain('Echo-Check-Synthetic-1!');
    });
  });

  describe('CSRF and origin checks (AC11)', () => {
    it('rejects a login without X-Requested-With with 403 and no session', async () => {
      const user = await createUser();

      const res = await api
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: PASSWORD });

      expectError(res, 403, 'FORBIDDEN');
      await expectNoSession(res);
    });

    it('rejects a login from a foreign Origin with 403 and no session', async () => {
      const user = await createUser();

      const res = await login(api, user.email).set('Origin', FOREIGN_ORIGIN);

      expectError(res, 403, 'FORBIDDEN');
      await expectNoSession(res);
    });

    it('allows a login from a configured Origin', async () => {
      const freshApi = await createFreshApi({ CORS_ORIGINS: ALLOWED_ORIGIN });
      const user = await createUser();

      const res = await login(freshApi, user.email).set('Origin', ALLOWED_ORIGIN);

      expect(res.status).toBe(200);
    });
  });
});
