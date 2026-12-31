import { expect } from 'vitest';
import request from 'supertest';
import { resetDb } from './db.js';
import { createSession } from './usersApi.js';
import { createDepartment, createEmployee } from './departmentsApi.js';
import { EMPLOYEES_URL, employeesClient, expectPublicEmployee } from './employeesApi.js';
import { createApp } from '../../src/app.js';

/**
 * Helpers for the Feature 08 (Employee Search, Filter and Pagination) suites.
 * Behaviour is driven through HTTP only.
 */

let counter = 0;

/**
 * Creates an employee whose searchable values are neutral filler, so that a
 * search term can only hit the values a test sets on purpose. The default
 * fixture of departmentsApi.js has words such as "employee" in its email.
 */
export function seedPerson(departmentId, overrides = {}) {
  counter += 1;
  return createEmployee(departmentId, {
    firstName: 'Zed',
    lastName: 'Quux',
    email: `z${counter}@fixture.test`,
    employeeCode: `ZZ-${counter}`,
    ...overrides,
  });
}

/** Empties the database and returns a signed-in caller with one department. */
export async function setupEmployeeSearch(role = 'HR') {
  await resetDb();
  const api = request(createApp());
  const caller = await createSession({ role });
  const department = await createDepartment({ name: 'Engineering' });
  return {
    api,
    caller,
    department,
    list: (query) => employeesClient(api, caller).list(query),
    // Sends the query string exactly as written, e.g. with repeated parameters.
    listRaw: (queryString) =>
      api.get(`${EMPLOYEES_URL}?${queryString}`).set('Cookie', caller.header),
    seed: (overrides) => seedPerson(department.id, overrides),
  };
}

export function idsOf(res) {
  return res.body.data.map((employee) => employee.id);
}

/** Asserts a successful list response with exactly this meta and approved fields only. */
export function expectPage(res, meta) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.success).toBe(true);
  expect(res.body.meta).toEqual(meta);
  expect(Array.isArray(res.body.data)).toBe(true);
  for (const employee of res.body.data) expectPublicEmployee(employee);
}

/**
 * Asserts that a request with default paging matched exactly these rows, in any
 * order. Only for up to 10 rows, the default page size.
 */
export function expectMatches(res, rows) {
  const total = rows.length;
  expectPage(res, { page: 1, limit: 10, total, totalPages: total === 0 ? 0 : 1 });
  expect(idsOf(res).sort()).toEqual(rows.map((row) => row.id).sort());
}
