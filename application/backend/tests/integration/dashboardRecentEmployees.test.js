import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createSession } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { expectPublicEmployee, toApiEmployee } from '../helpers/employeesApi.js';
import { dashboardClient, expectInvalidQuery } from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/dashboard/recent-employees: FR6, FR11, AC4, AC5, AC9. */

let client;
let department;

beforeEach(async () => {
  await resetDb();
  client = dashboardClient(request(createApp()), await createSession({ role: 'HR' }));
  department = await createDepartment({ name: 'Engineering' });
});

/** Creation instant of the n-th oldest fixture. */
const createdAt = (n) => new Date(Date.UTC(2024, 0, 1, 0, 0, n));

/** Creates employees oldest first and returns them newest first. */
async function seedSequence(count) {
  const rows = [];
  for (let n = 1; n <= count; n += 1) {
    rows.push(await createEmployee(department.id, { createdAt: createdAt(n) }));
  }
  return rows.reverse();
}

const ids = (rows) => rows.map((row) => row.id);

/** The spec gives no success message for this endpoint, so its text is not asserted. */
function expectRecent(res) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(Object.keys(res.body).sort()).toEqual(['data', 'message', 'success']);
  expect(res.body.success).toBe(true);
  expect(res.body.message).toBeTypeOf('string');
  expect(Array.isArray(res.body.data)).toBe(true);
  for (const employee of res.body.data) expectPublicEmployee(employee);
  return res.body.data;
}

describe('number of records (AC4)', () => {
  it('returns the 5 newest by default', async () => {
    const newestFirst = await seedSequence(7);

    const data = expectRecent(await client.recent());

    expect(ids(data)).toEqual(ids(newestFirst.slice(0, 5)));
  });

  it.each([1, 2, 6, 20])('returns the newest %i when asked', async (limit) => {
    const newestFirst = await seedSequence(22);

    const data = expectRecent(await client.recent({ limit }));

    expect(ids(data)).toEqual(ids(newestFirst.slice(0, limit)));
  });

  it('returns every employee when there are fewer than the limit', async () => {
    const newestFirst = await seedSequence(3);

    const data = expectRecent(await client.recent({ limit: 20 }));

    expect(ids(data)).toEqual(ids(newestFirst));
  });
});

describe('item shape', () => {
  it('matches the employee API, including inactive employees and departments', async () => {
    const closed = await createDepartment({
      name: 'Closed',
      description: 'Internal note',
      isActive: false,
    });
    const active = await createEmployee(department.id, {
      phone: '+911234567890',
      joiningDate: new Date('2023-03-15'),
      createdAt: createdAt(1),
    });
    const inactive = await createEmployee(closed.id, {
      status: 'INACTIVE',
      createdAt: createdAt(2),
    });

    const data = expectRecent(await client.recent());

    expect(data).toEqual([toApiEmployee(inactive, closed), toApiEmployee(active, department)]);
  });
});

describe('ordering', () => {
  it('orders by createdAt, not by insertion, joining date or last update', async () => {
    const rows = {};
    for (const [key, created, joined] of [
      ['middle', 2, '2026-01-01'],
      ['newest', 3, '2020-01-01'],
      ['oldest', 1, '2025-01-01'],
    ]) {
      rows[key] = await createEmployee(department.id, {
        createdAt: createdAt(created),
        joiningDate: new Date(joined),
        updatedAt: createdAt(10 - created),
      });
    }

    const data = expectRecent(await client.recent());

    expect(ids(data)).toEqual(ids([rows.newest, rows.middle, rows.oldest]));
  });

  it('breaks a createdAt tie by ascending id, also where the limit cuts', async () => {
    const tied = ['3', '5', '1', '4', '2'].map(
      (digit) => `${digit.repeat(8)}-1111-4111-8111-111111111111`,
    );
    for (const id of tied) await createEmployee(department.id, { id, createdAt: createdAt(1) });
    const newer = await createEmployee(department.id, { createdAt: createdAt(2) });
    const sorted = [...tied].sort();

    const all = expectRecent(await client.recent({ limit: 20 }));
    const cut = expectRecent(await client.recent({ limit: 3 }));

    expect(ids(all)).toEqual([newer.id, ...sorted]);
    expect(ids(cut)).toEqual([newer.id, sorted[0], sorted[1]]);
  });

  it('shows a newly created employee first', async () => {
    await seedSequence(5);
    expectRecent(await client.recent());

    const added = await createEmployee(department.id, { createdAt: createdAt(100) });
    const data = expectRecent(await client.recent());

    expect(data).toHaveLength(5);
    expect(data[0].id).toBe(added.id);
  });
});

describe('empty dataset (AC5)', () => {
  it.each([{}, { limit: 20 }])('returns an empty list for %j', async (query) => {
    expect(expectRecent(await client.recent(query))).toEqual([]);
  });
});

describe('limit validation (AC9)', () => {
  it.each([
    '',
    '0',
    '-1',
    '21',
    '100',
    '1.5',
    'abc',
    '1e1',
    '0x5',
    '5,6',
    'Infinity',
    '99999999999999999999',
  ])('returns 400 for limit=%j', async (limit) => {
    expectInvalidQuery(await client.recent({ limit }), 'limit');
  });

  it.each(['limit=5&limit=5', 'limit=1&limit=2'])('returns 400 for %s', async (queryString) => {
    expectInvalidQuery(await client.get('recent-employees', queryString), 'limit');
  });
});

describe('unknown parameters', () => {
  it.each([
    'isActive=true',
    'sortBy=firstName&sortOrder=asc',
    'orderBy=passwordHash',
    'select[passwordHash]=true',
    'page=2',
  ])('ignores %s', async (queryString) => {
    const older = await createEmployee(department.id, {
      firstName: 'Aaa',
      createdAt: createdAt(1),
    });
    const newer = await createEmployee(department.id, {
      firstName: 'Zzz',
      status: 'INACTIVE',
      createdAt: createdAt(2),
    });

    const data = expectRecent(await client.get('recent-employees', queryString));

    expect(ids(data)).toEqual([newer.id, older.id]);
  });
});
