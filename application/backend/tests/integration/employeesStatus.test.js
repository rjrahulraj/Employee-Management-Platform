import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createSession, createAdminSession } from '../helpers/usersApi.js';
import { departmentsClient, createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import {
  employeesClient,
  findEmployee,
  toApiEmployee,
  expectEmployee,
  expectNoEmployeeInternals,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/employees/:id/status: FR7, FR10, AC7, AC8, AC9. */

// In the past, so that any write visibly moves updatedAt.
const PAST = new Date('2024-01-01T00:00:00.000Z');

describe('PATCH /api/v1/employees/:id/status', () => {
  let api;
  let admin;
  let client;
  let department;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = employeesClient(api, admin);
    department = await createDepartment({ name: 'Engineering' });
  });

  const createIn = (departmentId, overrides = {}) =>
    createEmployee(departmentId, { phone: '+911234567890', updatedAt: PAST, ...overrides });

  describe('activation and deactivation (AC8)', () => {
    it.each(['ADMIN', 'HR'])('lets %s deactivate, preserving all data (AC9)', async (role) => {
      const caller = employeesClient(api, await createSession({ role }));
      const employee = await createIn(department.id);

      const res = await caller.setStatus(employee.id, { isActive: false });

      expectEmployee(res, { isActive: false });
      const row = await findEmployee(employee.id);
      expect(row).toEqual({ ...employee, status: 'INACTIVE', updatedAt: expect.any(Date) });
      expect(row.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
      expect(res.body.data).toEqual(toApiEmployee(row, department));
      expect(await prisma.employee.count()).toBe(1);
    });

    it.each(['ADMIN', 'HR'])('lets %s reactivate an employee', async (role) => {
      const caller = employeesClient(api, await createSession({ role }));
      const employee = await createIn(department.id, { status: 'INACTIVE' });

      const res = await caller.setStatus(employee.id, { isActive: true });

      expectEmployee(res, { isActive: true });
      expect((await findEmployee(employee.id)).status).toBe('ACTIVE');
    });

    it('can deactivate an employee whose department is inactive', async () => {
      const closed = await createDepartment({ isActive: false });
      const employee = await createIn(closed.id, { status: 'INACTIVE' });

      const res = await client.setStatus(employee.id, { isActive: false });

      expectEmployee(res, { isActive: false });
    });

    it('lets the department be deactivated once its last employee is inactive', async () => {
      const departments = departmentsClient(api, admin);
      const employee = await createIn(department.id);
      expectError(await departments.setStatus(department.id, { isActive: false }), 409, 'CONFLICT');
      expect((await client.setStatus(employee.id, { isActive: false })).status).toBe(200);

      const res = await departments.setStatus(department.id, { isActive: false });

      expect(res.status, JSON.stringify(res.body)).toBe(200);
    });
  });

  describe('setting the current status again', () => {
    it.each([
      ['active', true, 'ACTIVE', true],
      ['inactive', false, 'INACTIVE', true],
      ['inactive in an inactive department', false, 'INACTIVE', false],
    ])('changes nothing when the employee is %s', async (_label, isActive, status, open) => {
      const home = await createDepartment({ isActive: open });
      const employee = await createIn(home.id, { status });

      const res = await client.setStatus(employee.id, { isActive });

      expectEmployee(res, { isActive, updatedAt: PAST.toISOString() });
      expect(await findEmployee(employee.id)).toEqual(employee);
    });
  });

  describe('inactive department (AC7)', () => {
    it('returns 409 when reactivating an employee of an inactive department', async () => {
      const closed = await createDepartment({ isActive: false });
      const employee = await createIn(closed.id, { status: 'INACTIVE' });

      const res = await client.setStatus(employee.id, { isActive: true });

      expectError(res, 409, 'CONFLICT');
      expectNoEmployeeInternals(res);
      expect(await findEmployee(employee.id)).toEqual(employee);
    });

    it('reactivates once the employee is moved to an active department', async () => {
      const closed = await createDepartment({ isActive: false });
      const employee = await createIn(closed.id, { status: 'INACTIVE' });
      expect((await client.update(employee.id, { departmentId: department.id })).status).toBe(200);

      const res = await client.setStatus(employee.id, { isActive: true });

      expectEmployee(res, { isActive: true, departmentId: department.id });
    });
  });

  describe('validation', () => {
    it.each([
      ['an empty object', {}],
      ['a string value', { isActive: 'false' }],
      ['a numeric value', { isActive: 0 }],
      ['a null value', { isActive: null }],
      ['the column name', { status: 'INACTIVE' }],
      ['an extra employee field', { isActive: false, firstName: 'Sneaky' }],
      ['an extra unknown field', { isActive: false, unexpected: 1 }],
      ['an array body', []],
    ])('returns 400 for %s and changes nothing', async (_label, body) => {
      const employee = await createIn(department.id);

      const res = await client.setStatus(employee.id, body);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(await findEmployee(employee.id)).toEqual(employee);
    });

    it('returns 400 for a malformed id', async () => {
      const res = await client.setStatus('not-a-uuid', { isActive: false });

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it.each([true, false])('returns 404 for an unknown id (isActive %s)', async (isActive) => {
      // Positive control: the route exists.
      const employee = await createIn(department.id);
      expect((await client.setStatus(employee.id, { isActive: false })).status).toBe(200);

      const res = await client.setStatus(UNKNOWN_ID, { isActive });

      expectError(res, 404, 'NOT_FOUND');
    });
  });
});
