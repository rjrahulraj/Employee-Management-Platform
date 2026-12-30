import { expect } from 'vitest';
import { prisma } from './db.js';
import { createUser, sessionCookies, CSRF_HEADER } from './auth.js';
import { issueRefreshToken } from '../../src/services/refreshToken.service.js';

/**
 * Helpers for the Feature 05 (User Management) endpoints. Behaviour is driven
 * through HTTP only; no service or controller names are assumed.
 */

export const USERS_URL = '/api/v1/users';

/** Spec section 6 plus the approved "name" clarification. Sorted. */
export const PUBLIC_FIELDS = ['createdAt', 'email', 'id', 'isActive', 'name', 'role', 'updatedAt'];

/** Synthetic password satisfying the approved policy. */
export const VALID_PASSWORD = 'Synthetic-Create-Pass-1!';

export const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let emailCounter = 0;

/** Lower-case, unique, synthetic email address. */
export function uniqueEmail(prefix = 'managed') {
  emailCounter += 1;
  return `${prefix}-${Date.now()}-${emailCounter}@example.com`;
}

/** A valid POST /users body. */
export function newUserBody(overrides = {}) {
  return {
    name: 'New Person',
    email: uniqueEmail('new'),
    password: VALID_PASSWORD,
    role: 'HR',
    ...overrides,
  };
}

/** Creates a fixture user together with a signed-in session. */
export async function createSession(overrides = {}) {
  const user = await createUser(overrides);
  const session = await sessionCookies(user);
  return { user, ...session };
}

export function createAdminSession(overrides = {}) {
  return createSession({ role: 'ADMIN', ...overrides });
}

/**
 * Binds the user-management endpoints to a session. Unsafe methods carry the
 * CSRF header. Pass no session to send unauthenticated requests.
 * @param {import('supertest').Agent} api
 * @param {{ header: string }} [session]
 */
export function usersClient(api, session) {
  const signed = (req) => (session ? req.set('Cookie', session.header) : req);
  return {
    list: (query = {}) => signed(api.get(USERS_URL)).query(query),
    get: (id) => signed(api.get(`${USERS_URL}/${id}`)),
    create: (body) => signed(api.post(USERS_URL).set(CSRF_HEADER)).send(body),
    update: (id, body) => signed(api.patch(`${USERS_URL}/${id}`).set(CSRF_HEADER)).send(body),
    setStatus: (id, body) =>
      signed(api.patch(`${USERS_URL}/${id}/status`).set(CSRF_HEADER)).send(body),
    remove: (id) => signed(api.delete(`${USERS_URL}/${id}`).set(CSRF_HEADER)),
  };
}

/** Asserts an object exposes exactly the public user fields. */
export function expectPublicUser(data, expected = {}) {
  expect(data).toBeTypeOf('object');
  expect(Object.keys(data).sort()).toEqual(PUBLIC_FIELDS);
  expect(Number.isNaN(Date.parse(data.createdAt))).toBe(false);
  expect(Number.isNaN(Date.parse(data.updatedAt))).toBe(false);
  expect(data).toMatchObject(expected);
}

/** Asserts no password hash or refresh-token data appears anywhere in the body. */
export function expectNoSensitiveData(res) {
  expect(JSON.stringify(res.body)).not.toMatch(
    /passwordHash|password_hash|tokenHash|token_hash|familyId|refreshToken|\$2[aby]\$/i,
  );
}

/** Asserts a successful single-user response with only public fields. */
export function expectUser(res, expected = {}, status = 200) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.success).toBe(true);
  expect(res.body.meta).toBeUndefined();
  expectPublicUser(res.body.data, expected);
  expectNoSensitiveData(res);
}

export function findUser(id) {
  return prisma.user.findUnique({ where: { id } });
}

export function countActiveTokens(userId) {
  return prisma.refreshToken.count({ where: { userId, revokedAt: null } });
}

export function countActiveAdmins() {
  return prisma.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } });
}

/** Issues several independent refresh-token families for a user. */
export async function seedSessions(userId, families = 2) {
  const tokens = [];
  for (let index = 0; index < families; index += 1) {
    tokens.push(await issueRefreshToken(userId));
  }
  return tokens;
}
