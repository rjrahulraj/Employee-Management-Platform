import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import {
  employeesClient,
  newEmployeeBody,
  expectNoEmployeeInternals,
  startBehindEmployeeWriteLock,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/** Concurrent requests for one identifier: FR8, AC3, spec section 9. */
describe('concurrent requests for the same employee code or email', () => {
  let client;
  let department;

  beforeEach(async () => {
    await resetDb();
    client = employeesClient(request(createApp()), await createAdminSession());
    department = await createDepartment();
  });

  const create = (overrides) => client.create(newEmployeeBody(department.id, overrides));

  function expectOneWinner(responses, successStatus, field) {
    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([successStatus, ...Array(responses.length - 1).fill(409)]);
    for (const res of responses.filter((r) => r.status === 409)) {
      expectError(res, 409, 'CONFLICT');
      expect(res.body.error.details.map((detail) => detail.field)).toEqual([field]);
      expectNoEmployeeInternals(res);
    }
  }

  it.each([
    ['identical codes', 'employeeCode', ['EMP500', 'EMP500', 'EMP500', 'EMP500']],
    [
      'codes differing in case and whitespace',
      'employeeCode',
      ['EMP500', 'emp500', 'Emp500', '  eMp500  '],
    ],
    ['identical emails', 'email', Array(4).fill('race@example.com')],
    [
      'emails differing in case and whitespace',
      'email',
      ['race@example.com', 'RACE@EXAMPLE.COM', 'Race@Example.com', '  race@example.com  '],
    ],
  ])('creates exactly one employee from %s', async (_label, field, values) => {
    const { responses, waiters } = await startBehindEmployeeWriteLock(
      values.map((value) => () => create({ [field]: value })),
    );

    expectOneWinner(responses, 201, field);
    // Proves the requests were in flight together.
    expect(waiters).toBeGreaterThanOrEqual(2);
    expect(await prisma.employee.count()).toBe(1);
  });

  it('lets only one of two employees take the same new email', async () => {
    const first = await createEmployee(department.id);
    const second = await createEmployee(department.id);

    const { responses, waiters } = await startBehindEmployeeWriteLock([
      () => client.update(first.id, { email: 'shared@example.com' }),
      () => client.update(second.id, { email: 'SHARED@example.com' }),
    ]);

    expectOneWinner(responses, 200, 'email');
    expect(waiters).toBeGreaterThanOrEqual(2);
    expect(await prisma.employee.count({ where: { email: 'shared@example.com' } })).toBe(1);
  });

  it('holds across repeated unforced attempts', async () => {
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const employeeCode = `RACE-${iteration}`;
      const email = `unforced-${iteration}@example.com`;

      const byCode = await Promise.all([1, 2, 3].map(() => create({ employeeCode })));
      expectOneWinner(byCode, 201, 'employeeCode');
      const byEmail = await Promise.all([1, 2, 3].map(() => create({ email })));
      expectOneWinner(byEmail, 201, 'email');
      expect(await prisma.employee.count({ where: { employeeCode } })).toBe(1);
      expect(await prisma.employee.count({ where: { email } })).toBe(1);
    }
  });
});
