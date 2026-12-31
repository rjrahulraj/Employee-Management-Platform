import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { createSession, uniqueEmail } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import {
  dashboardClient,
  expectDashboard,
  seedEmployees,
  MESSAGES,
} from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/dashboard/overview: FR1-FR3, FR7, FR11, AC1, AC5. */

const NONE = { total: 0, active: 0, inactive: 0 };

let api;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
});

async function signIn(role = 'HR') {
  return dashboardClient(api, await createSession({ role }));
}

async function createUsers(count, overrides) {
  for (let index = 0; index < count; index += 1) await createUser(overrides);
}

describe('accurate counts (AC1)', () => {
  it('counts employees, departments and users by status and role', async () => {
    const client = await signIn('HR');
    await createUsers(1, { role: 'ADMIN' });
    await createUsers(2, { role: 'ADMIN', status: 'INACTIVE' });
    await createUsers(3, { role: 'HR' });
    const first = await createDepartment();
    const second = await createDepartment();
    await createDepartment();
    const closed = await createDepartment({ isActive: false });
    await seedEmployees(first.id, 6);
    await seedEmployees(second.id, 3);
    await seedEmployees(second.id, 1, { status: 'INACTIVE' });
    await seedEmployees(closed.id, 3, { status: 'INACTIVE' });

    const res = await client.overview();

    expectDashboard(res, MESSAGES.overview, {
      employees: { total: 13, active: 9, inactive: 4 },
      departments: { total: 4, active: 3, inactive: 1 },
      // byRole includes inactive users: two of the three ADMINs are inactive.
      users: { total: 7, active: 5, inactive: 2, byRole: { ADMIN: 3, HR: 4 } },
    });
  });

  it('counts far more records than any list page holds', async () => {
    const client = await signIn('ADMIN');
    await prisma.user.createMany({
      data: Array.from({ length: 110 }, (_, index) => ({
        name: 'Bulk User',
        email: uniqueEmail('bulk'),
        passwordHash: 'synthetic-hash-never-used-for-login',
        role: 'HR',
        status: index < 40 ? 'INACTIVE' : 'ACTIVE',
      })),
    });
    await prisma.department.createMany({
      data: Array.from({ length: 105 }, (_, index) => ({
        name: `Bulk Dept ${index}`,
        isActive: index >= 30,
      })),
    });
    const department = await createDepartment({ name: 'Home' });
    await seedEmployees(department.id, 70);
    await seedEmployees(department.id, 60, { status: 'INACTIVE' });

    const res = await client.overview();

    expectDashboard(res, MESSAGES.overview, {
      employees: { total: 130, active: 70, inactive: 60 },
      departments: { total: 106, active: 76, inactive: 30 },
      users: { total: 111, active: 71, inactive: 40, byRole: { ADMIN: 1, HR: 110 } },
    });
  });

  it('reports zero active records when every record is inactive', async () => {
    const client = await signIn('HR');
    const department = await createDepartment({ isActive: false });
    await seedEmployees(department.id, 2, { status: 'INACTIVE' });

    const res = await client.overview();

    expectDashboard(res, MESSAGES.overview, {
      employees: { total: 2, active: 0, inactive: 2 },
      departments: { total: 1, active: 0, inactive: 1 },
      users: { total: 1, active: 1, inactive: 0, byRole: { ADMIN: 0, HR: 1 } },
    });
  });

  it('reflects the current database state on every request', async () => {
    const client = await signIn('HR');
    const department = await createDepartment();
    await seedEmployees(department.id, 2);
    const users = { total: 1, active: 1, inactive: 0, byRole: { ADMIN: 0, HR: 1 } };
    expectDashboard(await client.overview(), MESSAGES.overview, {
      employees: { total: 2, active: 2, inactive: 0 },
      departments: { total: 1, active: 1, inactive: 0 },
      users,
    });

    const [employee] = await prisma.employee.findMany({ take: 1 });
    await prisma.employee.update({ where: { id: employee.id }, data: { status: 'INACTIVE' } });
    await createDepartment({ isActive: false });
    await createUsers(1, { role: 'ADMIN', status: 'INACTIVE' });

    expectDashboard(await client.overview(), MESSAGES.overview, {
      employees: { total: 2, active: 1, inactive: 1 },
      departments: { total: 2, active: 1, inactive: 1 },
      users: { total: 2, active: 1, inactive: 1, byRole: { ADMIN: 1, HR: 1 } },
    });
  });
});

describe('empty datasets (AC5)', () => {
  // The signed-in caller always exists, so the user counts cannot all be zero.
  it.each([
    ['ADMIN', { ADMIN: 1, HR: 0 }],
    ['HR', { ADMIN: 0, HR: 1 }],
  ])('returns zero counts, including the unused role, for an %s caller', async (role, byRole) => {
    const client = await signIn(role);

    const res = await client.overview();

    expectDashboard(res, MESSAGES.overview, {
      employees: NONE,
      departments: NONE,
      users: { total: 1, active: 1, inactive: 0, byRole },
    });
  });
});

describe('unknown parameters', () => {
  it('are ignored', async () => {
    const client = await signIn('HR');
    const department = await createDepartment();
    await seedEmployees(department.id, 1);
    await seedEmployees(department.id, 1, { status: 'INACTIVE' });

    const res = await client.get(
      'overview',
      'status=ACTIVE&isActive=true&role=ADMIN&from=not-a-date&where[status]=ACTIVE',
    );

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.employees).toEqual({ total: 2, active: 1, inactive: 1 });
    expect(res.body.data.users.byRole).toEqual({ ADMIN: 0, HR: 1 });
  });
});
