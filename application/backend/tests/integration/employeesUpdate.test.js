import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { CSRF_HEADER } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createSession, createAdminSession } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import {
  EMPLOYEES_URL,
  employeesClient,
  findEmployee,
  toApiEmployee,
  expectEmployee,
  expectNoEmployeeInternals,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/employees/:id: FR4-FR6, FR8, FR10-FR12, AC3, AC6, AC7, AC10. */

// In the past, so that any write visibly moves updatedAt.
const PAST = new Date('2024-01-01T00:00:00.000Z');

describe('PATCH /api/v1/employees/:id', () => {
  let api;
  let admin;
  let client;
  let department;
  let employee;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = employeesClient(api, admin);
    department = await createDepartment({ name: 'Engineering' });
    employee = await createEmployee(department.id, {
      employeeCode: 'EMP001',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
      phone: '+911234567890',
      designation: 'Software Engineer',
      joiningDate: new Date('2026-01-15'),
      createdAt: PAST,
      updatedAt: PAST,
    });
  });

  const patch = (body) => client.update(employee.id, body);

  async function expectUnchanged(expected = employee) {
    expect(await findEmployee(expected.id)).toEqual(expected);
  }

  describe('successful updates (AC6)', () => {
    it.each([
      ['firstName', 'Jonathan'],
      ['lastName', 'Smith'],
      ['email', 'jonathan@example.com'],
      ['phone', '+447700900123'],
      ['designation', 'Senior Software Engineer'],
      ['dateOfJoining', '2999-06-30'],
    ])('changes only %s', async (field, value) => {
      const before = toApiEmployee(employee, department);

      const res = await patch({ [field]: value });

      expectEmployee(res);
      expect(res.body.data).toEqual({
        ...before,
        [field]: value,
        updatedAt: expect.any(String),
      });
      expect(Date.parse(res.body.data.updatedAt)).toBeGreaterThan(PAST.getTime());
      const row = await findEmployee(employee.id);
      expect(res.body.data).toEqual(toApiEmployee(row, department));
    });

    it('lets HR change several fields at once', async () => {
      const hr = employeesClient(api, await createSession({ role: 'HR' }));
      const changes = { firstName: 'Jonathan', designation: 'Senior Software Engineer' };

      expectEmployee(await hr.update(employee.id, changes), changes);
      expect(await findEmployee(employee.id)).toMatchObject(changes);
    });

    it('normalizes values as on create', async () => {
      const res = await patch({
        firstName: '  Jonathan  ',
        lastName: '  Smith  ',
        designation: '  Staff Engineer  ',
        email: '  Jonathan.SMITH@Example.COM  ',
      });

      const expected = {
        firstName: 'Jonathan',
        lastName: 'Smith',
        designation: 'Staff Engineer',
        email: 'jonathan.smith@example.com',
      };
      expectEmployee(res, expected);
      expect(await findEmployee(employee.id)).toMatchObject(expected);
    });

    it('clears the phone with null', async () => {
      expectEmployee(await patch({ phone: null }), { phone: null });
      expect((await findEmployee(employee.id)).phone).toBeNull();
    });

    it('accepts the employee own email in another letter case', async () => {
      const res = await patch({ email: 'JOHN.DOE@example.com' });

      expectEmployee(res, { email: 'john.doe@example.com' });
    });

    it('keeps an inactive employee inactive', async () => {
      await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });

      expectEmployee(await patch({ firstName: 'Jonathan' }), { isActive: false });
      expect((await findEmployee(employee.id)).status).toBe('INACTIVE');
    });
  });

  describe('department reassignment (AC7, FR6)', () => {
    it('moves the employee to another active department', async () => {
      const target = await createDepartment({ name: 'Platform' });

      const res = await patch({ departmentId: target.id });

      expectEmployee(res, {
        departmentId: target.id,
        department: { id: target.id, name: 'Platform', isActive: true },
      });
      expect((await findEmployee(employee.id)).departmentId).toBe(target.id);
    });

    it('returns 404 for a department that does not exist and changes nothing', async () => {
      // Positive control: the route exists.
      expect((await client.get(employee.id)).status).toBe(200);

      const res = await patch({ departmentId: UNKNOWN_ID, firstName: 'Not Applied' });

      expectError(res, 404, 'NOT_FOUND');
      expectNoEmployeeInternals(res);
      await expectUnchanged();
    });

    it.each(['ACTIVE', 'INACTIVE'])(
      'returns 409 when moving an %s employee to an inactive department',
      async (status) => {
        const current = await prisma.employee.update({
          where: { id: employee.id },
          data: { status, updatedAt: PAST },
        });
        const inactive = await createDepartment({ isActive: false });

        const res = await patch({ departmentId: inactive.id, firstName: 'Not Applied' });

        expectError(res, 409, 'CONFLICT');
        expectNoEmployeeInternals(res);
        await expectUnchanged(current);
      },
    );

    it('allows resending the current department after it became inactive', async () => {
      await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });
      await prisma.department.update({ where: { id: department.id }, data: { isActive: false } });

      const res = await patch({ departmentId: department.id, firstName: 'Jonathan' });

      expectEmployee(res, {
        firstName: 'Jonathan',
        departmentId: department.id,
        department: { id: department.id, name: 'Engineering', isActive: false },
        isActive: false,
      });
    });

    it('treats the current department id in upper case as unchanged', async () => {
      await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });
      await prisma.department.update({ where: { id: department.id }, data: { isActive: false } });

      const res = await patch({ departmentId: department.id.toUpperCase() });

      expectEmployee(res, { departmentId: department.id });
    });

    it('allows other fields to change while the department is inactive', async () => {
      await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });
      await prisma.department.update({ where: { id: department.id }, data: { isActive: false } });

      expectEmployee(await patch({ designation: 'Alumnus' }), { designation: 'Alumnus' });
    });
  });

  describe('duplicate email (AC3)', () => {
    it.each(['other@example.com', 'OTHER@EXAMPLE.COM', '  Other@Example.com  '])(
      'returns 409 for %j and applies nothing',
      async (email) => {
        const other = await createEmployee(department.id, { email: 'other@example.com' });

        const res = await patch({ email, firstName: 'Not Applied' });

        expectError(res, 409, 'CONFLICT');
        expect(res.body.error.details.map((detail) => detail.field)).toEqual(['email']);
        expectNoEmployeeInternals(res);
        await expectUnchanged();
        await expectUnchanged(other);
      },
    );
  });

  describe('validation and protected fields', () => {
    it.each([
      ['employeeCode', 'EMP999'],
      ['employeeCode', 'EMP001'],
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['isActive', false],
      ['status', 'INACTIVE'],
      ['joiningDate', '2020-01-01'],
      ['department', { name: 'Injected' }],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['unexpected', 'value'],
    ])('returns 400 for the field %s (%j) and applies nothing', async (field, value) => {
      const res = await patch({ firstName: 'Not Applied', [field]: value });

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it.each([
      ['an empty object', {}],
      ['an array', []],
      ['an empty firstName', { firstName: '' }],
      ['a whitespace-only lastName', { lastName: '   ' }],
      ['a 101-character designation', { designation: 'd'.repeat(101) }],
      ['a null firstName', { firstName: null }],
      ['a null email', { email: null }],
      ['a null departmentId', { departmentId: null }],
      ['a null dateOfJoining', { dateOfJoining: null }],
      ['a NUL character', { firstName: 'a\u0000b' }],
      ['a lone surrogate', { designation: 'a\uD800' }],
      ['an invalid email', { email: 'not-an-email' }],
      ['an empty phone', { phone: '' }],
      ['a phone with dashes', { phone: '+1-555-0101' }],
      ['a malformed departmentId', { departmentId: 'abc' }],
      ['an impossible date', { dateOfJoining: '2026-02-30' }],
      ['a datetime', { dateOfJoining: '2026-01-15T00:00:00Z' }],
      ['one valid and one invalid field', { firstName: 'Valid', lastName: '' }],
    ])('returns 400 for %s and changes nothing', async (_label, body) => {
      const res = await patch(body);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it('returns 400 for a request with no body', async () => {
      const res = await api
        .patch(`${EMPLOYEES_URL}/${employee.id}`)
        .set(CSRF_HEADER)
        .set('Cookie', admin.header);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it('returns 400 for a malformed employee id', async () => {
      const res = await client.update('not-a-uuid', { firstName: 'Nobody' });

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it('returns 404 for an unknown employee id', async () => {
      // Positive control: the route exists.
      expect((await client.get(employee.id)).status).toBe(200);

      const res = await client.update(UNKNOWN_ID, { firstName: 'Nobody' });

      expectError(res, 404, 'NOT_FOUND');
      await expectUnchanged();
    });
  });
});
