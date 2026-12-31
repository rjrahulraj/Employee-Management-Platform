import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createSession } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import {
  EMPLOYEES_URL,
  employeesClient,
  toApiEmployee,
  expectEmployee,
  expectPublicEmployee,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/employees and GET /api/v1/employees/:id: FR2, FR3, FR12, AC4, AC5, AC10. */
describe.each(['ADMIN', 'HR'])('reading employees as %s', (role) => {
  let api;
  let caller;
  let client;
  let department;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    caller = await createSession({ role });
    client = employeesClient(api, caller);
    department = await createDepartment({ name: 'Engineering' });
  });

  async function createMany(count) {
    for (let index = 0; index < count; index += 1) {
      await createEmployee(department.id);
    }
  }

  function expectList(res, meta, length) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBeTypeOf('string');
    expect(res.body.meta).toEqual(meta);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(length);
    for (const employee of res.body.data) expectPublicEmployee(employee);
  }

  describe('pagination (AC4)', () => {
    it('returns an empty list with total 0 when there are no employees', async () => {
      expectList(await client.list(), { page: 1, limit: 10, total: 0, totalPages: 0 }, 0);
    });

    it('defaults to page 1 with 10 items', async () => {
      await createMany(14);

      expectList(await client.list(), { page: 1, limit: 10, total: 14, totalPages: 2 }, 10);
    });

    it('returns every employee exactly once across pages', async () => {
      await createMany(15);
      const ids = [];

      for (const [page, length] of [
        [1, 6],
        [2, 6],
        [3, 3],
      ]) {
        const res = await client.list({ page, limit: 6 });
        expectList(res, { page, limit: 6, total: 15, totalPages: 3 }, length);
        ids.push(...res.body.data.map((employee) => employee.id));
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
      'limit=5&limit=6',
    ])('returns 400 for %s', async (queryString) => {
      const res = await api.get(`${EMPLOYEES_URL}?${queryString}`).set('Cookie', caller.header);

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('contents and ordering', () => {
    it('returns each employee with its own department, active or not', async () => {
      const closed = await createDepartment({ name: 'Closed', isActive: false });
      const active = await createEmployee(department.id, {
        createdAt: new Date('2024-02-01'),
        phone: '+911234567890',
      });
      const inactive = await createEmployee(closed.id, {
        createdAt: new Date('2024-01-01'),
        status: 'INACTIVE',
      });

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 2, totalPages: 1 }, 2);
      expect(res.body.data).toEqual([
        toApiEmployee(active, department),
        toApiEmployee(inactive, closed),
      ]);
    });

    it('lists the newest employee first', async () => {
      // Inserted out of order, so insertion order cannot satisfy the assertion.
      for (const [firstName, createdAt] of [
        ['Middle', '2024-02-01'],
        ['Newest', '2024-03-01'],
        ['Oldest', '2024-01-01'],
      ]) {
        await createEmployee(department.id, { firstName, createdAt: new Date(createdAt) });
      }

      const res = await client.list();

      expectList(res, { page: 1, limit: 10, total: 3, totalPages: 1 }, 3);
      expect(res.body.data.map((e) => e.firstName)).toEqual(['Newest', 'Middle', 'Oldest']);
    });

    it('breaks a createdAt tie by ascending id, across pages too', async () => {
      const createdAt = new Date('2024-01-01');
      const ids = ['2', '4', '1', '3'].map((d) => `${d.repeat(8)}-1111-4111-8111-111111111111`);
      for (const id of ids) await createEmployee(department.id, { id, createdAt });

      const first = await client.list({ limit: 2, page: 1 });
      const second = await client.list({ limit: 2, page: 2 });

      expectList(first, { page: 1, limit: 2, total: 4, totalPages: 2 }, 2);
      expectList(second, { page: 2, limit: 2, total: 4, totalPages: 2 }, 2);
      expect([...first.body.data, ...second.body.data].map((e) => e.id)).toEqual([...ids].sort());
    });
  });

  describe('GET /:id (AC5)', () => {
    it.each([
      ['an active employee with a phone', { phone: '+911234567890' }, true],
      ['an inactive employee without one', { status: 'INACTIVE' }, true],
      ['an inactive employee of an inactive department', { status: 'INACTIVE' }, false],
    ])('returns exactly the approved fields of %s', async (_label, overrides, isActive) => {
      const home = await createDepartment({ name: 'Home', isActive });
      const employee = await createEmployee(home.id, overrides);

      const res = await client.get(employee.id);

      expectEmployee(res);
      expect(res.body.data).toEqual(toApiEmployee(employee, home));
    });

    it('returns 404 for an unknown id', async () => {
      const employee = await createEmployee(department.id);
      // Positive control: the route exists.
      expect((await client.get(employee.id)).status).toBe(200);

      expectError(await client.get(UNKNOWN_ID), 404, 'NOT_FOUND');
    });

    it.each(['abc', '123', `${UNKNOWN_ID}0`])('returns 400 for the malformed id %s', async (id) => {
      expectError(await client.get(id), 400, 'VALIDATION_ERROR');
    });
  });
});
