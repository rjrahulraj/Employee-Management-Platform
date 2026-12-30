import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, refreshCookieHeader } from '../helpers/auth.js';
import { login, me, accessCookie, expectError, withoutRequestId } from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';
import { signAccessToken } from '../../src/utils/token.js';

/** Integration tests for GET /api/v1/auth/me (Feature 04: AC10). */
describe('GET /api/v1/auth/me', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  async function signedInUser(overrides = {}) {
    const user = await createUser(overrides);
    return { user, accessToken: await signAccessToken({ sub: user.id }) };
  }

  function expiredToken(userId) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setIssuedAt(now - 3600)
      .setExpirationTime(now - 60)
      .sign(new TextEncoder().encode(config.JWT_ACCESS_SECRET));
  }

  /** Swaps the subject in the payload while keeping the original signature. */
  function withForgedSubject(token, sub) {
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, sub })).toString('base64url');
    return `${header}.${forged}.${signature}`;
  }

  describe('success', () => {
    it.each(['ADMIN', 'HR'])('returns exactly id, email and role for %s', async (role) => {
      const { user, accessToken } = await signedInUser({ role });

      const res = await me(api, accessToken);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        message: 'User retrieved successfully',
        data: { id: user.id, email: user.email, role },
      });
    });

    it('accepts the access cookie issued by login', async () => {
      const user = await createUser();
      const loggedIn = await login(api, user.email);
      expect(loggedIn.status).toBe(200);

      const res = await me(api, accessCookie(loggedIn).value);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(user.id);
    });

    it('returns current database values rather than values from login time', async () => {
      const { user, accessToken } = await signedInUser({ role: 'HR' });
      await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });

      const res = await me(api, accessToken);

      expect(res.status).toBe(200);
      expect(res.body.data.role).toBe('ADMIN');
    });
  });

  describe('failures return 401 UNAUTHENTICATED', () => {
    const failures = {
      'a missing access cookie': () => me(api),
      'a malformed token': () => me(api, 'not-a-jwt'),
      'a tampered token': async () => {
        const { accessToken } = await signedInUser();
        const other = await createUser();
        return me(api, withForgedSubject(accessToken, other.id));
      },
      'an expired token': async () => {
        const user = await createUser();
        return me(api, await expiredToken(user.id));
      },
      'an inactive user': async () => {
        const { accessToken } = await signedInUser({ status: 'INACTIVE' });
        return me(api, accessToken);
      },
      'a deleted user': async () => {
        const { user, accessToken } = await signedInUser();
        await prisma.user.delete({ where: { id: user.id } });
        return me(api, accessToken);
      },
      'only a refresh cookie': () =>
        api
          .get('/api/v1/auth/me')
          .set('Cookie', refreshCookieHeader('synthetic-refresh-token-value')),
      'only an Authorization header': async () => {
        const { accessToken } = await signedInUser();
        return api.get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);
      },
    };

    it.each(Object.keys(failures))('rejects %s', async (label) => {
      const res = await failures[label]();

      expectError(res, 401, 'UNAUTHENTICATED');
    });

    it('returns identical bodies apart from requestId', async () => {
      const bodies = [];
      for (const act of Object.values(failures)) {
        const res = await act();
        expectError(res, 401, 'UNAUTHENTICATED');
        bodies.push(withoutRequestId(res.body));
      }

      for (const body of bodies) {
        expect(body).toEqual(bodies[0]);
      }
    });
  });
});
