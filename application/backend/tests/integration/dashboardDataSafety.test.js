import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createSession, expectNoSensitiveData, seedSessions } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { dashboardClient, snapshotDatabase, ENDPOINTS } from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/** Dashboard responses expose nothing internal (AC8) and requests are read-only. */

let api;
let other;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  other = await createSession({ role: 'ADMIN', name: 'Private Person' });
  await seedSessions(other.user.id);
  const department = await createDepartment({
    name: 'Engineering',
    description: 'Confidential department note',
  });
  const closed = await createDepartment({ name: 'Closed', isActive: false });
  await createEmployee(department.id);
  await createEmployee(closed.id, { status: 'INACTIVE' });
});

describe.each(ENDPOINTS)('GET /dashboard/%s', (path) => {
  it.each(['ADMIN', 'HR'])('exposes no sensitive or internal data to %s (AC8)', async (role) => {
    const caller = await createSession({ role });

    const res = await dashboardClient(api, caller).get(path);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expectNoSensitiveData(res);
    const body = JSON.stringify(res.body);
    for (const { user } of [caller, other]) {
      expect(body).not.toContain(user.id);
      expect(body).not.toContain(user.email);
    }
    expect(body).not.toContain('Private Person');
    expect(body).not.toContain('Confidential department note');
    expect(body).not.toMatch(/joiningDate|joining_date|_count|prisma/i);
  });
});

describe('read-only', () => {
  it('leaves every table unchanged after valid and rejected requests', async () => {
    const client = dashboardClient(api, await createSession({ role: 'ADMIN' }));
    const before = await snapshotDatabase();

    for (const [path, queryString, status] of [
      ['overview', '', 200],
      ['department-distribution', '', 200],
      ['joining-trends', '', 200],
      ['joining-trends', 'groupBy=year&from=2024-01-01&to=2024-12-31', 200],
      ['joining-trends', 'groupBy=week', 400],
      ['recent-employees', '', 200],
      ['recent-employees', 'limit=20', 200],
      ['recent-employees', 'limit=0', 400],
    ]) {
      const res = await client.get(path, queryString);
      expect(res.status, `${path}?${queryString}`).toBe(status);
    }

    expect(await snapshotDatabase()).toEqual(before);
  });
});
