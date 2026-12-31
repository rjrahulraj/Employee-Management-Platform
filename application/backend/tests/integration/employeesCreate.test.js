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
  newEmployeeBody,
  findEmployee,
  toApiEmployee,
  expectEmployee,
  expectNoEmployeeInternals,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/** POST /api/v1/employees: FR1, FR5, FR8, FR10-FR12, AC2, AC3, AC7, AC10. */
describe('POST /api/v1/employees', () => {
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

  const body = (overrides) => newEmployeeBody(department.id, overrides);

  async function expectCount(count) {
    expect(await prisma.employee.count()).toBe(count);
  }

  describe('successful creation (AC2)', () => {
    it.each(['ADMIN', 'HR'])('lets %s create an active employee', async (role) => {
      const caller = employeesClient(api, await createSession({ role }));
      const input = body({ employeeCode: 'EMP001', email: 'john@example.com' });

      const res = await caller.create(input);

      expectEmployee(res, { ...input, isActive: true }, 201);
      const row = await findEmployee(res.body.data.id);
      expect(res.body.data).toEqual(toApiEmployee(row, department));
      expect(row.status).toBe('ACTIVE');
      expect(row.joiningDate.toISOString()).toBe('2026-01-15T00:00:00.000Z');
    });

    it('does not create a user account', async () => {
      const usersBefore = await prisma.user.findMany({ orderBy: { id: 'asc' } });
      const input = body();

      expect((await client.create(input)).status).toBe(201);

      expect(await prisma.user.findMany({ orderBy: { id: 'asc' } })).toEqual(usersBefore);
    });

    it('trims text, upper-cases the code and lower-cases the email', async () => {
      const res = await client.create(
        body({
          employeeCode: '  emp-7a  ',
          firstName: '  Mary  Jane  ',
          lastName: '\t van der Berg \n',
          email: '  Mary.JANE@Example.COM  ',
          designation: '  Lead   Engineer  ',
        }),
      );

      const expected = {
        employeeCode: 'EMP-7A',
        firstName: 'Mary  Jane',
        lastName: 'van der Berg',
        email: 'mary.jane@example.com',
        designation: 'Lead   Engineer',
      };
      expectEmployee(res, expected, 201);
      expect(await findEmployee(res.body.data.id)).toMatchObject(expected);
    });

    it.each([
      ['omitted', undefined],
      ['null', null],
    ])('stores a null phone when it is %s', async (_label, phone) => {
      const input = body({ phone });

      const res = await client.create(input);

      expectEmployee(res, { phone: null }, 201);
      expect((await findEmployee(res.body.data.id)).phone).toBeNull();
    });

    it.each([
      ['7 digits', '1234567'],
      ['15 digits', '123456789012345'],
      ['a plus and 7 digits', '+1234567'],
      ['a plus and 15 digits', '+123456789012345'],
    ])('accepts a phone of %s', async (_label, phone) => {
      expectEmployee(await client.create(body({ phone })), { phone }, 201);
    });

    it.each([
      ['a leap day', '2024-02-29'],
      ['a past date', '1999-12-31'],
      ['a future date', '2999-01-01'],
    ])('accepts %s as the date of joining', async (_label, dateOfJoining) => {
      const res = await client.create(body({ dateOfJoining }));

      expectEmployee(res, { dateOfJoining }, 201);
      expect((await findEmployee(res.body.data.id)).joiningDate.toISOString()).toBe(
        `${dateOfJoining}T00:00:00.000Z`,
      );
    });

    it.each([
      ['a 20-character code', { employeeCode: 'C'.repeat(20) }],
      ['a 100-character first name', { firstName: 'f'.repeat(100) }],
      ['a 100-character last name', { lastName: 'l'.repeat(100) }],
      ['a 100-character designation', { designation: 'd'.repeat(100) }],
      [
        'a 254-character email',
        {
          email: `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`,
        },
      ],
    ])('accepts %s', async (_label, overrides) => {
      expectEmployee(await client.create(body(overrides)), overrides, 201);
    });

    it('accepts non-ASCII text, including emoji', async () => {
      const names = {
        firstName: 'Zoë',
        lastName: 'Núñez',
        designation: 'Rocket \u{1F680} Lead',
      };

      expectEmployee(await client.create(body(names)), names, 201);
    });
  });

  describe('validation', () => {
    it.each([
      'employeeCode',
      'firstName',
      'lastName',
      'email',
      'departmentId',
      'designation',
      'dateOfJoining',
    ])('returns 400 when %s is missing', async (field) => {
      const input = body();
      delete input[field];

      const res = await client.create(input);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field.includes(field))).toBe(true);
      await expectCount(0);
    });

    it.each([
      ['employeeCode', 'empty', ''],
      ['employeeCode', 'whitespace only', '   '],
      ['employeeCode', '21 characters', 'C'.repeat(21)],
      ['employeeCode', 'a number', 1001],
      ['employeeCode', 'null', null],
      ['firstName', 'empty', ''],
      ['firstName', 'whitespace only', '   '],
      ['firstName', '101 characters', 'f'.repeat(101)],
      ['firstName', 'a number', 42],
      ['firstName', 'null', null],
      ['firstName', 'a NUL character', 'Jo\u0000hn'],
      ['firstName', 'a lone surrogate', 'Jo\uD800hn'],
      ['lastName', 'empty', ''],
      ['lastName', 'whitespace only', '   '],
      ['lastName', '101 characters', 'l'.repeat(101)],
      ['lastName', 'an array', ['Doe']],
      ['lastName', 'a NUL character', 'Do\u0000e'],
      ['lastName', 'a lone surrogate', 'Do\uDC00e'],
      ['designation', 'empty', ''],
      ['designation', 'whitespace only', '   '],
      ['designation', '101 characters', 'd'.repeat(101)],
      ['designation', 'a boolean', true],
      ['designation', 'a NUL character', 'Dev\u0000'],
      ['designation', 'a lone surrogate', 'Dev\uD800'],
      ['email', 'empty', ''],
      ['email', 'whitespace only', '   '],
      ['email', 'without an @', 'john.example.com'],
      ['email', 'without a domain', 'john@'],
      ['email', 'with a space', 'jo hn@example.com'],
      [
        'email',
        '255 characters',
        `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`,
      ],
      ['email', 'null', null],
      ['phone', 'empty', ''],
      ['phone', '6 digits', '123456'],
      ['phone', '16 digits', '1234567890123456'],
      ['phone', 'a plus only', '+'],
      ['phone', 'two plus signs', '++1234567'],
      ['phone', 'a trailing plus', '1234567+'],
      ['phone', 'spaces inside', '+91 12345 67890'],
      ['phone', 'dashes', '+1-555-0101'],
      ['phone', 'parentheses', '(555)1234567'],
      ['phone', 'letters', '12345abcde'],
      ['phone', 'a number', 1234567890],
      ['departmentId', 'not a UUID', 'department-id'],
      ['departmentId', 'empty', ''],
      ['departmentId', 'null', null],
      ['dateOfJoining', '30 February', '2026-02-30'],
      ['dateOfJoining', '29 February of a common year', '2025-02-29'],
      ['dateOfJoining', 'month 13', '2026-13-01'],
      ['dateOfJoining', 'day 00', '2026-01-00'],
      ['dateOfJoining', 'a datetime', '2026-01-15T00:00:00.000Z'],
      ['dateOfJoining', 'day-month-year', '15-01-2026'],
      ['dateOfJoining', 'slashes', '2026/01/15'],
      ['dateOfJoining', 'unpadded', '2026-1-5'],
      ['dateOfJoining', 'empty', ''],
      ['dateOfJoining', 'a timestamp number', 1768435200000],
      ['dateOfJoining', 'null', null],
    ])('returns 400 when %s is %s', async (field, _label, value) => {
      const res = await client.create(body({ [field]: value }));

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field.includes(field))).toBe(true);
      await expectCount(0);
    });

    it.each([
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['isActive', false],
      ['status', 'INACTIVE'],
      ['joiningDate', '2020-01-01'],
      ['department', { name: 'Injected' }],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['password', 'Synthetic-Pass-1!'],
      ['unexpected', 'value'],
    ])('rejects the unsupported field %s', async (field, value) => {
      const res = await client.create(body({ [field]: value }));

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectCount(0);
    });

    it.each([
      ['an array body', '[]'],
      ['malformed JSON', '{"employeeCode": '],
      ['no body', undefined],
    ])('returns 400 for %s', async (_label, raw) => {
      const req = api.post(EMPLOYEES_URL).set(CSRF_HEADER).set('Cookie', admin.header);

      const res = await (raw === undefined
        ? req
        : req.set('Content-Type', 'application/json').send(raw));

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectCount(0);
    });
  });

  describe('duplicate identifiers (AC3, FR8)', () => {
    let existing;

    beforeEach(async () => {
      existing = await createEmployee(department.id, {
        employeeCode: 'EMP001',
        email: 'taken@example.com',
      });
    });

    async function expectConflict(res, field) {
      expectError(res, 409, 'CONFLICT');
      expect(res.body.error.details.map((detail) => detail.field)).toEqual([field]);
      expectNoEmployeeInternals(res);
      await expectCount(1);
      expect(await findEmployee(existing.id)).toEqual(existing);
    }

    it.each(['EMP001', 'emp001', 'Emp001', '  emp001  '])(
      'returns 409 for the employee code %j',
      async (employeeCode) => {
        await expectConflict(await client.create(body({ employeeCode })), 'employeeCode');
      },
    );

    it.each([
      'taken@example.com',
      'TAKEN@EXAMPLE.COM',
      'Taken@Example.com',
      '  taken@example.com  ',
    ])('returns 409 for the email %j', async (email) => {
      await expectConflict(await client.create(body({ email })), 'email');
    });

    it('returns 409 when the identifiers belong to an inactive employee', async () => {
      existing = await prisma.employee.update({
        where: { id: existing.id },
        data: { status: 'INACTIVE' },
      });

      await expectConflict(await client.create(body({ employeeCode: 'EMP001' })), 'employeeCode');
      await expectConflict(await client.create(body({ email: 'taken@example.com' })), 'email');
    });
  });

  describe('department assignment (AC7, FR10, FR11)', () => {
    it('returns 404 for a department that does not exist', async () => {
      // Positive control: the route exists.
      expect((await client.create(body())).status).toBe(201);

      const res = await client.create(newEmployeeBody(UNKNOWN_ID));

      expectError(res, 404, 'NOT_FOUND');
      expectNoEmployeeInternals(res);
      await expectCount(1);
    });

    it('returns 409 for an inactive department', async () => {
      const inactive = await createDepartment({ isActive: false });

      const res = await client.create(newEmployeeBody(inactive.id));

      expectError(res, 409, 'CONFLICT');
      expectNoEmployeeInternals(res);
      await expectCount(0);
    });
  });
});
