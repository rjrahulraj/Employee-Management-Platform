import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { expectError, login, me, refresh } from '../helpers/authApi.js';
import {
  UNKNOWN_ID,
  usersClient,
  createSession,
  createAdminSession,
  expectUser,
  findUser,
  countActiveTokens,
} from '../helpers/usersApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/users/:id/status: FR6, AC7, AC10. */
describe('PATCH /api/v1/users/:id/status', () => {
  let api;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    client = usersClient(api, await createAdminSession());
  });

  it('deactivates a user, who then loses all access', async () => {
    const target = await createSession();

    const res = await client.setStatus(target.user.id, { isActive: false });

    expectUser(res, { id: target.user.id, isActive: false, role: 'HR' });
    expect((await findUser(target.user.id)).status).toBe('INACTIVE');
    expectError(await me(api, target.accessToken), 401, 'UNAUTHENTICATED');
    expectError(await refresh(api, target.refreshToken), 401, 'UNAUTHENTICATED');
    expectError(await login(api, target.user.email), 401, 'INVALID_CREDENTIALS');
  });

  it('reactivates an inactive user, who can then log in', async () => {
    const user = await createUser({ status: 'INACTIVE' });

    const res = await client.setStatus(user.id, { isActive: true });

    expectUser(res, { id: user.id, isActive: true });
    expect((await findUser(user.id)).status).toBe('ACTIVE');
    expect((await login(api, user.email)).status).toBe(200);
  });

  it('does not restore revoked sessions on reactivation', async () => {
    const target = await createSession();
    expect((await client.setStatus(target.user.id, { isActive: false })).status).toBe(200);

    const res = await client.setStatus(target.user.id, { isActive: true });

    expectUser(res, { isActive: true });
    expect(await countActiveTokens(target.user.id)).toBe(0);
    expectError(await refresh(api, target.refreshToken), 401, 'UNAUTHENTICATED');
  });

  it.each([
    ['active', 'ACTIVE', true],
    ['inactive', 'INACTIVE', false],
  ])('changes nothing when an %s user is set to the same state', async (_l, status, isActive) => {
    const user = await createUser({ status });

    const res = await client.setStatus(user.id, { isActive });

    expectUser(res, { id: user.id, isActive });
    expect(await findUser(user.id)).toEqual(user);
  });

  it.each([
    ['an empty object', {}],
    ['a string value', { isActive: 'false' }],
    ['a numeric value', { isActive: 0 }],
    ['a null value', { isActive: null }],
    ['the status column name', { status: 'INACTIVE' }],
    ['an extra role field', { isActive: false, role: 'ADMIN' }],
    ['an extra name field', { isActive: false, name: 'Sneaky Change' }],
  ])('returns 400 for %s and changes nothing', async (_label, body) => {
    const target = await createSession();

    const res = await client.setStatus(target.user.id, body);

    expectError(res, 400, 'VALIDATION_ERROR');
    expect(await findUser(target.user.id)).toEqual(target.user);
    expect(await countActiveTokens(target.user.id)).toBe(1);
  });

  it('returns 400 for a malformed id', async () => {
    const res = await client.setStatus('not-a-uuid', { isActive: false });

    expectError(res, 400, 'VALIDATION_ERROR');
  });

  it('returns 404 for an unknown id', async () => {
    // Positive control: the route exists.
    const user = await createUser();
    expect((await client.setStatus(user.id, { isActive: false })).status).toBe(200);

    const res = await client.setStatus(UNKNOWN_ID, { isActive: false });

    expectError(res, 404, 'NOT_FOUND');
  });
});
