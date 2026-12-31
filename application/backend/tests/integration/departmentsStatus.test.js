import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  createEmployee,
  findDepartment,
  expectDepartment,
  expectNoInternals,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/departments/:id/status: FR5, FR9, AC2, AC7, AC9. */
describe('PATCH /api/v1/departments/:id/status', () => {
  let api;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    client = departmentsClient(api, await createAdminSession());
  });

  describe('deactivation', () => {
    it('deactivates a department without employees', async () => {
      const department = await createDepartment({ name: 'Empty', description: 'Kept' });

      const res = await client.setStatus(department.id, { isActive: false });

      expectDepartment(res, {
        id: department.id,
        name: 'Empty',
        description: 'Kept',
        isActive: false,
      });
      expect((await findDepartment(department.id)).isActive).toBe(false);
    });

    it('is not blocked by INACTIVE employees and leaves them alone', async () => {
      const department = await createDepartment();
      const employees = [
        await createEmployee(department.id, { status: 'INACTIVE' }),
        await createEmployee(department.id, { status: 'INACTIVE' }),
      ];

      const res = await client.setStatus(department.id, { isActive: false });

      expectDepartment(res, { isActive: false });
      for (const employee of employees) {
        expect(await prisma.employee.findUnique({ where: { id: employee.id } })).toEqual(employee);
      }
    });

    it('is not blocked by ACTIVE employees of another department', async () => {
      const department = await createDepartment();
      const other = await createDepartment();
      await createEmployee(other.id);

      const res = await client.setStatus(department.id, { isActive: false });

      expectDepartment(res, { isActive: false });
      expect((await findDepartment(other.id)).isActive).toBe(true);
    });

    it.each([
      ['one ACTIVE employee', ['ACTIVE']],
      ['several ACTIVE employees', ['ACTIVE', 'ACTIVE']],
      ['ACTIVE and INACTIVE employees', ['INACTIVE', 'ACTIVE', 'INACTIVE']],
    ])('returns 409 with %s and changes nothing', async (_label, statuses) => {
      const department = await createDepartment();
      for (const status of statuses) await createEmployee(department.id, { status });

      const res = await client.setStatus(department.id, { isActive: false });

      expectError(res, 409, 'CONFLICT');
      expectNoInternals(res);
      expect(await findDepartment(department.id)).toEqual(department);
    });

    it('succeeds once the last ACTIVE employee becomes inactive', async () => {
      const department = await createDepartment();
      const employee = await createEmployee(department.id);
      expectError(await client.setStatus(department.id, { isActive: false }), 409, 'CONFLICT');
      await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });

      const res = await client.setStatus(department.id, { isActive: false });

      expectDepartment(res, { isActive: false });
    });
  });

  describe('reactivation', () => {
    it('reactivates an inactive department', async () => {
      const department = await createDepartment({ isActive: false });

      const res = await client.setStatus(department.id, { isActive: true });

      expectDepartment(res, { id: department.id, isActive: true });
      expect((await findDepartment(department.id)).isActive).toBe(true);
    });

    it('supports a deactivate then reactivate round trip', async () => {
      const department = await createDepartment({ name: 'Round Trip', description: 'Same' });
      expectDepartment(await client.setStatus(department.id, { isActive: false }), {
        isActive: false,
      });

      const res = await client.setStatus(department.id, { isActive: true });

      expectDepartment(res, { name: 'Round Trip', description: 'Same', isActive: true });
    });
  });

  describe('setting the current status again', () => {
    it.each([
      ['active', true, []],
      ['inactive', false, []],
      ['active and has ACTIVE employees', true, ['ACTIVE']],
    ])('changes nothing when the department is %s', async (_label, isActive, statuses) => {
      const department = await createDepartment({
        isActive,
        // In the past, so that any write would visibly move updatedAt.
        updatedAt: new Date('2024-01-01'),
      });
      for (const status of statuses) await createEmployee(department.id, { status });

      const res = await client.setStatus(department.id, { isActive });

      expectDepartment(res, { isActive, updatedAt: department.updatedAt.toISOString() });
      expect(await findDepartment(department.id)).toEqual(department);
    });
  });

  describe('validation', () => {
    it.each([
      ['an empty object', {}],
      ['a string value', { isActive: 'false' }],
      ['a numeric value', { isActive: 0 }],
      ['a null value', { isActive: null }],
      ['the column name', { is_active: false }],
      ['an extra name field', { isActive: false, name: 'Sneaky Change' }],
      ['an extra unknown field', { isActive: false, unexpected: 1 }],
      ['an array body', []],
    ])('returns 400 for %s and changes nothing', async (_label, body) => {
      const department = await createDepartment();

      const res = await client.setStatus(department.id, body);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(await findDepartment(department.id)).toEqual(department);
    });

    it('returns 400 for a malformed id', async () => {
      const res = await client.setStatus('not-a-uuid', { isActive: false });

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it.each([true, false])('returns 404 for an unknown id (isActive %s)', async (isActive) => {
      // Positive control: the route exists.
      const department = await createDepartment();
      expect((await client.setStatus(department.id, { isActive: false })).status).toBe(200);

      const res = await client.setStatus(UNKNOWN_ID, { isActive });

      expectError(res, 404, 'NOT_FOUND');
    });
  });
});
