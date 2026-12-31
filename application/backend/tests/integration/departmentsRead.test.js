import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createSession } from '../helpers/usersApi.js';
import {
  DEPARTMENTS_URL,
  departmentsClient,
  createDepartment,
  createEmployee,
  expectDepartment,
  expectPublicDepartment,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/**
 * GET /api/v1/departments and GET /api/v1/departments/:id: FR2, FR3, FR8, FR10,
 * AC3, AC5, AC6, AC9.
 */
describe.each(['ADMIN', 'HR'])('reading departments as %s', (role) => {
  let api;
  let caller;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    caller = await createSession({ role });
    client = departmentsClient(api, caller);
  });

  async function createMany(count) {
    for (let index = 0; index < count; index += 1) {
      await createDepartment({ name: `Member ${index}` });
    }
  }

  function expectList(res, meta, length) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBeTypeOf('string');
    expect(res.body.meta).toEqual(meta);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(length);
    for (const department of res.body.data) expectPublicDepartment(department);
  }

  const namesOf = (res) => res.body.data.map((department) => department.name).sort();
  const get = (queryString) =>
    api.get(`${DEPARTMENTS_URL}?${queryString}`).set('Cookie', caller.header);

  describe('pagination (AC5)', () => {
    it('returns an empty list with total 0 when there are no departments', async () => {
      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 0, totalPages: 0 }, 0);
    });

    it('defaults to page 1 with 10 items', async () => {
      await createMany(14);

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 14, totalPages: 2 }, 10);
    });

    it('returns every department exactly once across pages', async () => {
      await createMany(15);
      const ids = [];

      for (const [page, length] of [
        [1, 6],
        [2, 6],
        [3, 3],
      ]) {
        const res = await client.list({ page, limit: 6 });
        expectList(res, { page, limit: 6, total: 15, totalPages: 3 }, length);
        ids.push(...res.body.data.map((department) => department.id));
      }

      expect(new Set(ids).size).toBe(15);
    });

    it('accepts the maximum limit of 100', async () => {
      await createMany(3);

      const res = await client.list({ limit: 100 });

      expectList(res, { page: 1, limit: 100, total: 3, totalPages: 1 }, 3);
    });

    it('returns an empty page beyond the last one', async () => {
      await createMany(2);

      const res = await client.list({ page: 5 });

      expectList(res, { page: 5, limit: 10, total: 2, totalPages: 1 }, 0);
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
      'search=a%00b',
    ])('returns 400 for %s', async (queryString) => {
      const res = await get(queryString);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('ordering', () => {
    it('lists the newest department first', async () => {
      // Inserted out of order, so insertion order cannot satisfy the assertion.
      for (const [name, createdAt] of [
        ['Middle', '2024-02-01'],
        ['Newest', '2024-03-01'],
        ['Oldest', '2024-01-01'],
      ]) {
        await createDepartment({ name, createdAt: new Date(createdAt) });
      }

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 3, totalPages: 1 }, 3);
      expect(res.body.data.map((d) => d.name)).toEqual(['Newest', 'Middle', 'Oldest']);
    });

    it('breaks a createdAt tie by ascending id, across pages too', async () => {
      const createdAt = new Date('2024-01-01');
      const ids = ['2', '4', '1', '3'].map((d) => `${d.repeat(8)}-1111-4111-8111-111111111111`);
      for (const id of ids) await createDepartment({ id, createdAt });

      const first = await client.list({ limit: 2, page: 1 });
      const second = await client.list({ limit: 2, page: 2 });

      expectList(first, { page: 1, limit: 2, total: 4, totalPages: 2 }, 2);
      expectList(second, { page: 2, limit: 2, total: 4, totalPages: 2 }, 2);
      expect([...first.body.data, ...second.body.data].map((d) => d.id)).toEqual([...ids].sort());
    });
  });

  describe('search by name (AC5)', () => {
    beforeEach(async () => {
      await createDepartment({ name: 'Engineering' });
      await createDepartment({ name: 'Platform Engineering', isActive: false });
      // The description matches "engineer" but the name does not.
      await createDepartment({ name: 'Finance', description: 'Funds engineering work' });
    });

    it.each([
      ['a partial term', 'engineer', ['Engineering', 'Platform Engineering']],
      ['another letter case', 'eNGINEER', ['Engineering', 'Platform Engineering']],
      ['a term containing a space', 'form eng', ['Platform Engineering']],
      ['no match', 'no-such-department', []],
    ])('matches %s', async (_label, search, expected) => {
      const res = await client.list({ search });

      const total = expected.length;
      expectList(res, { page: 1, limit: 10, total, totalPages: total ? 1 : 0 }, total);
      expect(namesOf(res)).toEqual(expected);
    });

    it('paginates the filtered result and counts only matches', async () => {
      const first = await client.list({ search: 'engineer', limit: 1, page: 1 });
      const second = await client.list({ search: 'engineer', limit: 1, page: 2 });

      expectList(first, { page: 1, limit: 1, total: 2, totalPages: 2 }, 1);
      expectList(second, { page: 2, limit: 1, total: 2, totalPages: 2 }, 1);
      expect(first.body.data[0].id).not.toBe(second.body.data[0].id);
    });
  });

  describe('search takes LIKE special characters literally', () => {
    // Each name containing a special character has a look-alike that only a
    // wildcard or escape interpretation of the term would match.
    beforeEach(async () => {
      for (const name of [
        'Under_score',
        'Underxscore',
        'Per%cent',
        'Perxxcent',
        'Back\\slash',
        'Backslash',
      ]) {
        await createDepartment({ name });
      }
    });

    it.each([
      ['_', ['Under_score']],
      ['under_score', ['Under_score']],
      ['%', ['Per%cent']],
      ['per%cent', ['Per%cent']],
      ['\\', ['Back\\slash']],
      ['back\\slash', ['Back\\slash']],
      ['r%t', []],
    ])('searching for %s', async (search, expected) => {
      const res = await get(`search=${encodeURIComponent(search)}`);

      const total = expected.length;
      expectList(res, { page: 1, limit: 10, total, totalPages: total }, total);
      expect(namesOf(res)).toEqual(expected);
    });
  });

  describe('status filter (AC5)', () => {
    beforeEach(async () => {
      await createDepartment({ name: 'Sales East' });
      await createDepartment({ name: 'Sales West', isActive: false });
      await createDepartment({ name: 'Support' });
    });

    it.each([
      ['no filter', {}, ['Sales East', 'Sales West', 'Support']],
      ['isActive=true', { isActive: 'true' }, ['Sales East', 'Support']],
      ['isActive=false', { isActive: 'false' }, ['Sales West']],
      ['isActive=true with search', { isActive: 'true', search: 'sales' }, ['Sales East']],
      ['isActive=false with search', { isActive: 'false', search: 'sales' }, ['Sales West']],
    ])('applies %s', async (_label, query, expected) => {
      const res = await client.list(query);

      const total = expected.length;
      expectList(res, { page: 1, limit: 10, total, totalPages: 1 }, total);
      expect(namesOf(res)).toEqual(expected);
    });

    it('paginates within the filter', async () => {
      const res = await client.list({ isActive: 'true', limit: 1, page: 2 });

      expectList(res, { page: 2, limit: 1, total: 2, totalPages: 2 }, 1);
    });

    it.each([
      'isActive=TRUE',
      'isActive=False',
      'isActive=1',
      'isActive=0',
      'isActive=yes',
      'isActive=',
      'isActive=active',
      'isActive=true&isActive=false',
    ])('returns 400 for %s', async (queryString) => {
      const res = await get(queryString);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('GET /:id (AC6, AC9)', () => {
    it.each([
      ['an active department with a description', { description: 'Text' }, true],
      ['an inactive department without one', { isActive: false }, false],
    ])('returns exactly the approved fields of %s', async (_label, overrides, isActive) => {
      const department = await createDepartment({ name: 'Lookup Target', ...overrides });
      // Related rows must not leak into the response.
      await createEmployee(department.id, { status: 'INACTIVE' });

      const res = await client.get(department.id);

      expectDepartment(res);
      expect(res.body.data).toEqual({
        id: department.id,
        name: 'Lookup Target',
        description: overrides.description ?? null,
        isActive,
        createdAt: department.createdAt.toISOString(),
        updatedAt: department.updatedAt.toISOString(),
      });
    });

    it('returns 404 for an unknown id', async () => {
      const department = await createDepartment();
      // Positive control: the route exists.
      expect((await client.get(department.id)).status).toBe(200);

      const res = await client.get(UNKNOWN_ID);

      expectError(res, 404, 'NOT_FOUND');
    });

    it.each(['abc', '123', `${UNKNOWN_ID}0`])('returns 400 for the malformed id %s', async (id) => {
      const res = await client.get(id);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });
});
