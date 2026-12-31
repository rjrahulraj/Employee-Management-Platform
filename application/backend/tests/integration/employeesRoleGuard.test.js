import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody, findEmployee } from '../helpers/employeesApi.js';

/**
 * AC1: only ADMIN and HR. The database has no third role, so authentication is
 * replaced with a stub that reports one. This proves that the employee routes
 * apply a role check of their own, ahead of validation, and fail closed.
 */
const hoisted = vi.hoisted(() => ({ role: 'HR' }));

vi.mock('../../src/middleware/authenticate.js', () => ({
  authenticate: (req, _res, next) => {
    req.user = { id: '11111111-1111-4111-8111-111111111111', role: hoisted.role };
    next();
  },
}));

const { createApp } = await import('../../src/app.js');

describe('employee role check', () => {
  let client;
  let target;

  beforeEach(async () => {
    await resetDb();
    client = employeesClient(request(createApp()));
    const department = await createDepartment();
    target = await createEmployee(department.id);
    hoisted.role = 'HR';
  });

  it.each([
    ['GET /employees', () => client.list()],
    ['GET /employees/:id', () => client.get(target.id)],
    ['POST /employees', () => client.create(newEmployeeBody(target.departmentId))],
    ['PATCH /employees/:id', () => client.update(target.id, { designation: 'Changed' })],
    ['PATCH /employees/:id/status', () => client.setStatus(target.id, { isActive: false })],
    ['POST /employees with invalid input', () => client.create({ isActive: 'x' })],
    ['GET /employees with invalid input', () => client.list({ limit: 'x' })],
    ['GET /employees/:id with invalid input', () => client.get('not-a-uuid')],
    ['PATCH /employees/:id with invalid input', () => client.update('not-a-uuid', {})],
    ['PATCH /employees/:id/status with invalid input', () => client.setStatus('not-a-uuid', {})],
  ])('%s is 403 for any other role', async (_label, send) => {
    // Positive control: the route exists and an allowed role reaches it.
    expect((await client.get(target.id)).status).toBe(200);
    hoisted.role = 'OTHER';

    const res = await send();

    expectError(res, 403, 'FORBIDDEN');
    expect(res.body.data).toBeUndefined();
    expect(res.body.error.details).toBeUndefined();
    expect(await prisma.employee.count()).toBe(1);
    expect(await findEmployee(target.id)).toEqual(target);
  });
});
