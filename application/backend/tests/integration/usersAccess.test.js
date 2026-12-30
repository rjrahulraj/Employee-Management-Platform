import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { accessCookieHeader, refreshCookieHeader } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import {
  USERS_URL,
  usersClient,
  createSession,
  createAdminSession,
  newUserBody,
  findUser,
} from '../helpers/usersApi.js';
import { createApp } from '../../src/app.js';

/**
 * Feature 05 access control: AC1, AC11, FR9, plus "no user deletion"
 * (spec sections 7 and 11).
 */
const ENDPOINTS = [
  ['GET /users', (client) => client.list(), 200],
  ['GET /users/:id', (client, id) => client.get(id), 200],
  ['POST /users', (client) => client.create(newUserBody()), 201],
  ['PATCH /users/:id', (client, id) => client.update(id, { name: 'Changed Name' }), 200],
  ['PATCH /users/:id/status', (client, id) => client.setStatus(id, { isActive: false }), 200],
];

/** Flips one character in the middle of the JWT signature. */
function tamper(jwt) {
  const [header, payload, signature] = jwt.split('.');
  const middle = Math.floor(signature.length / 2);
  const swapped = signature[middle] === 'A' ? 'B' : 'A';
  return `${header}.${payload}.${signature.slice(0, middle)}${swapped}${signature.slice(middle + 1)}`;
}

describe('user management access control', () => {
  let api;
  let target;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    target = await createSession({ role: 'HR', name: 'Target User' });
  });

  /** Nothing was created and the target is exactly as before. */
  async function expectUntouched(expectedUserCount) {
    expect(await prisma.user.count()).toBe(expectedUserCount);
    expect(await findUser(target.user.id)).toEqual(target.user);
  }

  describe.each(ENDPOINTS)('%s', (_label, send, successStatus) => {
    it('is available to an active ADMIN', async () => {
      const admin = await createAdminSession();

      const res = await send(usersClient(api, admin), target.user.id);

      expect(res.status, JSON.stringify(res.body)).toBe(successStatus);
    });

    it('returns 401 without a session', async () => {
      const res = await send(usersClient(api), target.user.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      await expectUntouched(1);
    });

    it('returns 401 for a tampered access token', async () => {
      const admin = await createAdminSession();
      const forged = { header: accessCookieHeader(tamper(admin.accessToken)) };

      const res = await send(usersClient(api, forged), target.user.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      await expectUntouched(2);
    });

    it('returns 401 for a deactivated ADMIN holding a valid token', async () => {
      const admin = await createAdminSession({ status: 'INACTIVE' });

      const res = await send(usersClient(api, admin), target.user.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      await expectUntouched(2);
    });

    it('returns 403 for HR', async () => {
      const hr = await createSession({ role: 'HR' });

      const res = await send(usersClient(api, hr), target.user.id);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.body.data).toBeUndefined();
      await expectUntouched(2);
    });
  });

  it('returns 401 when only a refresh token cookie is presented', async () => {
    const admin = await createAdminSession();
    const refreshOnly = { header: refreshCookieHeader(admin.refreshToken) };

    const res = await usersClient(api, refreshOnly).list();

    expectError(res, 401, 'UNAUTHENTICATED');
  });

  it('refuses HR access to its own record', async () => {
    const res = await usersClient(api, target).get(target.user.id);

    expectError(res, 403, 'FORBIDDEN');
  });

  it('rejects HR before validating its input', async () => {
    const res = await usersClient(api, target).create({ role: 'ROOT' });

    expectError(res, 403, 'FORBIDDEN');
    expect(res.body.error.details).toBeUndefined();
  });

  it.each([
    ['POST /users', (req) => req.post(USERS_URL).send(newUserBody())],
    ['PATCH /users/:id', (req, id) => req.patch(`${USERS_URL}/${id}`).send({ name: 'No Header' })],
    [
      'PATCH /users/:id/status',
      (req, id) => req.patch(`${USERS_URL}/${id}/status`).send({ isActive: false }),
    ],
  ])('%s without the CSRF header is 403 and changes nothing', async (_label, send) => {
    const admin = await createAdminSession();
    // Positive control: the route exists and this session may use it.
    expect((await usersClient(api, admin).get(target.user.id)).status).toBe(200);

    const res = await send(api, target.user.id).set('Cookie', admin.header);

    expectError(res, 403, 'FORBIDDEN');
    await expectUntouched(2);
  });

  it('does not support deleting a user', async () => {
    const admin = await createAdminSession();
    const client = usersClient(api, admin);
    // Positive control: the 404 below is about the method, not a missing router.
    expect((await client.get(target.user.id)).status).toBe(200);

    const res = await client.remove(target.user.id);

    expectError(res, 404, 'NOT_FOUND');
    await expectUntouched(2);
  });
});
