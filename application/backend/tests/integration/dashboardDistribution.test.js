import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createSession } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import {
  dashboardClient,
  expectDashboard,
  seedEmployees,
  MESSAGES,
} from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/dashboard/department-distribution: FR4, FR11, AC2, AC5. */

let client;

beforeEach(async () => {
  await resetDb();
  client = dashboardClient(request(createApp()), await createSession({ role: 'HR' }));
});

const item = (department, employeeCount) => ({
  departmentId: department.id,
  departmentName: department.name,
  employeeCount,
});

describe('counts (AC2)', () => {
  it('lists active departments by name with all their employees, including zero', async () => {
    // Created out of name order, and with counts that follow neither order.
    const marketing = await createDepartment({ name: 'Marketing' });
    const alpha = await createDepartment({ name: 'Alpha' });
    const zeta = await createDepartment({ name: 'Zeta' });
    const finance = await createDepartment({ name: 'Finance' });
    const closed = await createDepartment({ name: 'Closed', isActive: false });
    await seedEmployees(marketing.id, 1);
    await seedEmployees(zeta.id, 3);
    await seedEmployees(zeta.id, 2, { status: 'INACTIVE' });
    await seedEmployees(finance.id, 2, { status: 'INACTIVE' });
    await seedEmployees(closed.id, 4, { status: 'INACTIVE' });

    const res = await client.distribution();

    expectDashboard(res, MESSAGES.distribution, [
      item(alpha, 0),
      item(finance, 2),
      item(marketing, 1),
      item(zeta, 5),
    ]);
  });

  it('is not paginated', async () => {
    const departments = [];
    for (let index = 10; index < 35; index += 1) {
      departments.push(await createDepartment({ name: `Unit ${index}` }));
    }

    const res = await client.distribution();

    expectDashboard(
      res,
      MESSAGES.distribution,
      departments.map((department) => item(department, 0)),
    );
  });

  it('follows the current department of each employee', async () => {
    const first = await createDepartment({ name: 'First' });
    const second = await createDepartment({ name: 'Second' });
    await seedEmployees(first.id, 2);
    expectDashboard(await client.distribution(), MESSAGES.distribution, [
      item(first, 2),
      item(second, 0),
    ]);

    await prisma.employee.updateMany({
      where: { departmentId: first.id },
      data: { departmentId: second.id },
    });

    expectDashboard(await client.distribution(), MESSAGES.distribution, [
      item(first, 0),
      item(second, 2),
    ]);
  });
});

describe('empty datasets (AC5)', () => {
  it('returns an empty list when there are no departments', async () => {
    expectDashboard(await client.distribution(), MESSAGES.distribution, []);
  });

  it('returns an empty list when every department is inactive', async () => {
    const closed = await createDepartment({ isActive: false });
    await seedEmployees(closed.id, 2, { status: 'INACTIVE' });

    expectDashboard(await client.distribution(), MESSAGES.distribution, []);
  });

  it('returns zero counts when there are departments but no employees', async () => {
    const first = await createDepartment({ name: 'First' });
    const second = await createDepartment({ name: 'Second' });

    expectDashboard(await client.distribution(), MESSAGES.distribution, [
      item(first, 0),
      item(second, 0),
    ]);
  });
});

describe('unknown parameters', () => {
  it.each(['includeInactive=true', 'isActive=false', 'page=2&limit=1', 'sortBy=employeeCount'])(
    'ignores %s',
    async (queryString) => {
      const first = await createDepartment({ name: 'First' });
      const second = await createDepartment({ name: 'Second' });
      await createDepartment({ name: 'Third', isActive: false });
      await seedEmployees(second.id, 1);

      const res = await client.get('department-distribution', queryString);

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual([item(first, 0), item(second, 1)]);
    },
  );
});
