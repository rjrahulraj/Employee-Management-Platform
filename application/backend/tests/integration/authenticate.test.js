import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, sessionCookies, accessCookieHeader, createTestApp } from '../helpers/auth.js';
import { signAccessToken } from '../../src/utils/token.js';

/**
 * Integration tests for src/middleware/authenticate.js
 * (AC12, AC13, AC14, AC17), run against a test-only app (see
 * tests/helpers/auth.js createTestApp) under the real `/api/v1` prefix.
 */
describe('authenticate middleware', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createTestApp({ withAuth: true }));
  });

  // -------------------------------------------------------------------
  // AC12 — valid session
  // -------------------------------------------------------------------
  describe('valid access cookie (AC12)', () => {
    it('sets req.user from fresh DB data and returns 200', async () => {
      const user = await createUser({ role: 'HR' });
      const { header } = await sessionCookies(user);

      const res = await api.get('/api/v1/whoami').set('Cookie', header);

      expect(res.status).toBe(200);
      expect(res.body.data.user).toMatchObject({ id: user.id, role: 'HR', email: user.email });
    });

    it('never includes passwordHash on req.user', async () => {
      const user = await createUser();
      const { header } = await sessionCookies(user);

      const res = await api.get('/api/v1/whoami').set('Cookie', header);

      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('ignores the Authorization header and relies on the cookie only', async () => {
      const user = await createUser();
      const { header } = await sessionCookies(user);
      const foreignToken = await signAccessToken({ sub: 'someone-else' });

      const res = await api
        .get('/api/v1/whoami')
        .set('Cookie', header)
        .set('Authorization', `Bearer ${foreignToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.user.id).toBe(user.id);
    });

    it('an Authorization header alone (no cookie) is not sufficient to authenticate', async () => {
      const user = await createUser();
      const validToken = await signAccessToken({ sub: user.id });

      const res = await api.get('/api/v1/whoami').set('Authorization', `Bearer ${validToken}`);

      expect(res.status).toBe(401);
    });
  });

  // -------------------------------------------------------------------
  // AC13 — identical 401 for every failure reason
  // -------------------------------------------------------------------
  describe('every authentication failure returns an identical 401 (AC13, AC17)', () => {
    async function failureBodies() {
      const user = await createUser();
      const { header: validHeader, accessToken } = await sessionCookies(user);

      const missing = await api.get('/api/v1/whoami');

      const malformed = await api.get('/api/v1/whoami').set('Cookie', 'accessToken=not-a-jwt');

      // Change the first signature character: all its bits count, whereas some bits of
      // the last one are padding, so editing the end can leave the signature intact.
      const [head, claims, signature] = accessToken.split('.');
      const forged = `${head}.${claims}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;

      const tampered = await api.get('/api/v1/whoami').set('Cookie', accessCookieHeader(forged));

      const inactiveUser = await createUser({ status: 'INACTIVE' });
      const { header: inactiveHeader } = await sessionCookies(inactiveUser);
      const inactive = await api.get('/api/v1/whoami').set('Cookie', inactiveHeader);

      return { missing, malformed, tampered, inactive, validHeader };
    }

    it('all failure responses return status 401', async () => {
      const { missing, malformed, tampered, inactive } = await failureBodies();
      expect(missing.status).toBe(401);
      expect(malformed.status).toBe(401);
      expect(tampered.status).toBe(401);
      expect(inactive.status).toBe(401);
    });

    it('all failure responses use the standard error envelope with code UNAUTHENTICATED', async () => {
      const { missing, malformed, tampered, inactive } = await failureBodies();
      for (const res of [missing, malformed, tampered, inactive]) {
        expect(res.body.success).toBe(false);
        expect(res.body.error.code).toBe('UNAUTHENTICATED');
      }
    });

    it('all failure responses share the identical message "Authentication required"', async () => {
      const { missing, malformed, tampered, inactive } = await failureBodies();
      for (const res of [missing, malformed, tampered, inactive]) {
        expect(res.body.message).toBe('Authentication required');
      }
    });

    it('a missing user id (token for a user that does not exist) returns the same 401 body', async () => {
      const bogusToken = await signAccessToken({ sub: '00000000-0000-0000-0000-000000000000' });
      const res = await api.get('/api/v1/whoami').set('Cookie', accessCookieHeader(bogusToken));

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
      expect(res.body.message).toBe('Authentication required');
    });

    it('failure responses include a requestId and no details/token values', async () => {
      const res = await api.get('/api/v1/whoami');

      expect(res.body.error.requestId).toBeDefined();
      expect(res.body.error.details).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/); // no JWT-looking substring
    });
  });

  // -------------------------------------------------------------------
  // AC14 — role/status changes effective on next request
  // -------------------------------------------------------------------
  describe('DB changes apply to the next request using the same token (AC14)', () => {
    it('a role change is reflected on the next request without re-login', async () => {
      const user = await createUser({ role: 'HR' });
      const { header } = await sessionCookies(user);

      const first = await api.get('/api/v1/whoami').set('Cookie', header);
      expect(first.body.data.user.role).toBe('HR');

      await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });

      const second = await api.get('/api/v1/whoami').set('Cookie', header);
      expect(second.body.data.user.role).toBe('ADMIN');
    });

    it('deactivating the user mid-session rejects the next request with 401', async () => {
      const user = await createUser({ status: 'ACTIVE' });
      const { header } = await sessionCookies(user);

      const first = await api.get('/api/v1/whoami').set('Cookie', header);
      expect(first.status).toBe(200);

      await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE' } });

      const second = await api.get('/api/v1/whoami').set('Cookie', header);
      expect(second.status).toBe(401);
    });
  });
});
