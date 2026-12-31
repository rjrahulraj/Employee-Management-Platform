import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { accessCookieHeader, refreshCookieHeader } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createSession, createAdminSession, UNKNOWN_ID } from '../helpers/usersApi.js';
import { dashboardClient, tamper, expiredToken, ENDPOINTS } from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';
import { signAccessToken } from '../../src/utils/token.js';

/** Dashboard access control: FR8, AC6. The third-role case is in dashboardRoleGuard. */

let api;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
});

function expectUnauthenticated(res) {
  expectError(res, 401, 'UNAUTHENTICATED');
  expect(res.body.data).toBeUndefined();
  expect(res.body.error.details).toBeUndefined();
}

describe.each(ENDPOINTS)('GET /dashboard/%s', (path) => {
  const send = (session) => dashboardClient(api, session).get(path);

  it.each(['ADMIN', 'HR'])('is available to an active %s', async (role) => {
    const res = await send(await createSession({ role }));

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 401 without a session', async () => {
    expectUnauthenticated(await send());
  });

  it('returns 401 for a tampered access token', async () => {
    const admin = await createAdminSession();

    expectUnauthenticated(await send({ header: accessCookieHeader(tamper(admin.accessToken)) }));
  });

  it('returns 401 for an expired access token', async () => {
    const admin = await createAdminSession();
    const token = await expiredToken(admin.user.id);

    expectUnauthenticated(await send({ header: accessCookieHeader(token) }));
  });

  it('returns 401 for a valid token of a user that does not exist', async () => {
    const token = await signAccessToken({ sub: UNKNOWN_ID });

    expectUnauthenticated(await send({ header: accessCookieHeader(token) }));
  });

  it.each(['ADMIN', 'HR'])('returns 401 for a deactivated %s', async (role) => {
    expectUnauthenticated(await send(await createSession({ role, status: 'INACTIVE' })));
  });

  it('returns 401 when only a refresh token cookie is presented', async () => {
    const admin = await createAdminSession();

    expectUnauthenticated(await send({ header: refreshCookieHeader(admin.refreshToken) }));
  });
});

describe('authentication runs before validation', () => {
  it.each([
    ['joining-trends', 'groupBy=week&from=x'],
    ['recent-employees', 'limit=abc'],
  ])('returns 401 without details for an invalid %s query', async (path, queryString) => {
    expectUnauthenticated(await dashboardClient(api).get(path, queryString));
  });
});
