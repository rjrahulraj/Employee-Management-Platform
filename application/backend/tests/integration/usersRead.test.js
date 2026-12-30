import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import {
  USERS_URL,
  UNKNOWN_ID,
  usersClient,
  createAdminSession,
  expectUser,
  expectPublicUser,
  expectNoSensitiveData,
} from '../helpers/usersApi.js';
import { createApp } from '../../src/app.js';

/**
 * GET /api/v1/users and GET /api/v1/users/:id: FR2, FR3, FR10, AC5, AC6, AC8.
 * List ordering is unspecified, so no test depends on it.
 */
describe('reading users', () => {
  let api;
  let admin;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession({ email: 'root.admin@example.net' });
    client = usersClient(api, admin);
  });

  async function createMany(count) {
    for (let index = 0; index < count; index += 1) {
      await createUser({ email: `member-${index}@example.com` });
    }
  }

  function expectList(res, meta, length) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Users retrieved successfully');
    expect(res.body.meta).toEqual(meta);
    expect(res.body.data).toHaveLength(length);
    for (const user of res.body.data) expectPublicUser(user);
    expectNoSensitiveData(res);
  }

  const emailsOf = (res) => res.body.data.map((user) => user.email).sort();

  describe('pagination (AC5)', () => {
    it('defaults to page 1 with 10 items', async () => {
      await createMany(14);

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 15, totalPages: 2 }, 10);
    });

    it('returns every user exactly once across pages', async () => {
      await createMany(14);
      const ids = [];

      for (const [page, length] of [
        [1, 6],
        [2, 6],
        [3, 3],
      ]) {
        const res = await client.list({ page, limit: 6 });
        expectList(res, { page, limit: 6, total: 15, totalPages: 3 }, length);
        ids.push(...res.body.data.map((user) => user.id));
      }

      expect(new Set(ids).size).toBe(15);
    });

    it('accepts the maximum limit of 100', async () => {
      await createMany(3);

      const res = await client.list({ limit: 100 });

      expectList(res, { page: 1, limit: 100, total: 4, totalPages: 1 }, 4);
    });

    it('returns an empty page beyond the last one', async () => {
      await createMany(2);

      const res = await client.list({ page: 5 });

      expectList(res, { page: 5, limit: 10, total: 3, totalPages: 1 }, 0);
    });

    it('includes inactive users', async () => {
      await createUser({ email: 'dormant@example.com', status: 'INACTIVE' });

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 2, totalPages: 1 }, 2);
      expect(res.body.data.find((user) => user.email === 'dormant@example.com').isActive).toBe(
        false,
      );
    });

    it.each([
      'page=0',
      'page=-1',
      'page=1.5',
      'page=abc',
      'page=1&page=2',
      'limit=0',
      'limit=-5',
      'limit=2.5',
      'limit=ten',
      'limit=101',
      'search=a&search=b',
    ])('returns 400 for %s', async (queryString) => {
      const res = await api.get(`${USERS_URL}?${queryString}`).set('Cookie', admin.header);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('email search (AC5)', () => {
    beforeEach(async () => {
      await createUser({ email: 'alice.smith@example.com' });
      await createUser({ email: 'malice@example.org' });
      // Name matches the term "alice" but the email does not.
      await createUser({ email: 'bob@example.com', name: 'Alice Bob' });
    });

    it.each([
      ['a partial term', 'alice', ['alice.smith@example.com', 'malice@example.org']],
      ['a different letter case', 'ALiCe', ['alice.smith@example.com', 'malice@example.org']],
      ['a term inside the address', '.smith@', ['alice.smith@example.com']],
      ['a domain', 'example.org', ['malice@example.org']],
    ])('matches %s', async (_label, search, expected) => {
      const res = await client.list({ search });

      expectList(
        res,
        { page: 1, limit: 10, total: expected.length, totalPages: 1 },
        expected.length,
      );
      expect(emailsOf(res)).toEqual(expected);
    });

    it('paginates the filtered result and counts only matches', async () => {
      const first = await client.list({ search: 'alice', limit: 1, page: 1 });
      const second = await client.list({ search: 'alice', limit: 1, page: 2 });

      expectList(first, { page: 1, limit: 1, total: 2, totalPages: 2 }, 1);
      expectList(second, { page: 2, limit: 1, total: 2, totalPages: 2 }, 1);
      expect(first.body.data[0].id).not.toBe(second.body.data[0].id);
    });

    it('reports total 0 and totalPages 0 when nothing matches', async () => {
      const res = await client.list({ search: 'no-such-address' });

      expectList(res, { page: 1, limit: 10, total: 0, totalPages: 0 }, 0);
    });
  });

  describe('search takes LIKE special characters literally (AC5)', () => {
    // Each address containing a special character has a look-alike that only a
    // wildcard or escape interpretation of the term would match.
    beforeEach(async () => {
      for (const email of [
        'under_score@example.com',
        'underxscore@example.com',
        'per%cent@example.com',
        'perxxcent@example.com',
        'back\\slash@example.com',
        'backslash@example.com',
      ]) {
        await createUser({ email });
      }
    });

    it.each([
      ['_', ['under_score@example.com']],
      ['under_score', ['under_score@example.com']],
      ['%', ['per%cent@example.com']],
      ['per%cent', ['per%cent@example.com']],
      ['\\', ['back\\slash@example.com']],
      ['back\\slash', ['back\\slash@example.com']],
      ['r%t', []],
    ])('searching for %s', async (search, expected) => {
      const res = await api
        .get(`${USERS_URL}?search=${encodeURIComponent(search)}`)
        .set('Cookie', admin.header);

      const total = expected.length;
      expectList(res, { page: 1, limit: 10, total, totalPages: total }, total);
      expect(emailsOf(res)).toEqual(expected);
    });
  });

  describe('GET /:id (AC6, AC8)', () => {
    it.each([
      ['an active HR user', { role: 'HR', status: 'ACTIVE' }, true],
      ['an inactive ADMIN user', { role: 'ADMIN', status: 'INACTIVE' }, false],
    ])('returns the public fields of %s', async (_label, overrides, isActive) => {
      const user = await createUser({ name: 'Lookup Target', ...overrides });

      const res = await client.get(user.id);

      expectUser(res);
      expect(res.body.data).toEqual({
        id: user.id,
        name: 'Lookup Target',
        email: user.email,
        role: overrides.role,
        isActive,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      });
    });

    it('returns 404 for an unknown id', async () => {
      // Positive control: the route exists.
      expect((await client.get(admin.user.id)).status).toBe(200);

      const res = await client.get(UNKNOWN_ID);

      expectError(res, 404, 'NOT_FOUND');
    });

    it.each(['abc', '123', `${UNKNOWN_ID}0`])('returns 400 for the malformed id %s', async (id) => {
      const res = await client.get(id);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });
});
