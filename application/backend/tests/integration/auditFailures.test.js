import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import {
  PASSWORD,
  sha256,
  login,
  logout,
  refresh,
  refreshCookie,
  issuedCookieNames,
  expectBothCookiesCleared,
  expectError,
} from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  newUserBody,
  countActiveTokens,
  seedSessions,
  uniqueEmail,
} from '../helpers/usersApi.js';
import { departmentsClient, createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';
import { snapshotDatabase } from '../helpers/dashboardApi.js';
import {
  breakAuditPersistence,
  repairAuditPersistence,
  expectSafeServerError,
  countAuditRows,
} from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/**
 * Audit persistence failures: AC8, AC9. A temporary trigger makes inserts into
 * audit_logs raise, whatever way the application writes them.
 */

let api;
let admin;
let users;
let departments;
let employees;

beforeEach(async () => {
  // Also clears a trigger left behind by an interrupted run.
  await repairAuditPersistence();
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  users = usersClient(api, admin);
  departments = departmentsClient(api, admin);
  employees = employeesClient(api, admin);
});

afterEach(async () => {
  await repairAuditPersistence();
});

function expectSuccess(res) {
  expect([200, 201], JSON.stringify(res.body)).toContain(res.status);
}

async function userWithSessions(overrides = {}) {
  const user = await createUser(overrides);
  await seedSessions(user.id, 2);
  return user;
}

const department = (overrides = {}) => createDepartment({ name: 'Fixture', ...overrides });
const employee = async (overrides = {}) => createEmployee((await department()).id, overrides);

async function reassignment(extra = {}) {
  const target = await employee();
  const destination = await createDepartment({ name: 'Destination' });
  return () => employees.update(target.id, { departmentId: destination.id, ...extra });
}

/** Each entry prepares its fixtures and returns the request to send. */
const MUTATIONS = {
  'user creation': async () => {
    const body = newUserBody();
    return () => users.create(body);
  },
  'user update': async () => {
    const { id } = await userWithSessions();
    return () => users.update(id, { name: 'Renamed' });
  },
  'user role change, with session revocation': async () => {
    const { id } = await userWithSessions();
    return () => users.update(id, { role: 'ADMIN' });
  },
  'user deactivation, with session revocation': async () => {
    const { id } = await userWithSessions();
    return () => users.setStatus(id, { isActive: false });
  },
  'user activation': async () => {
    const { id } = await createUser({ status: 'INACTIVE' });
    return () => users.setStatus(id, { isActive: true });
  },
  'department creation': async () => () => departments.create({ name: 'Logistics' }),
  'department update': async () => {
    const { id } = await department();
    return () => departments.update(id, { name: 'Renamed' });
  },
  'department deactivation': async () => {
    const { id } = await department();
    return () => departments.setStatus(id, { isActive: false });
  },
  'department activation': async () => {
    const { id } = await department({ isActive: false });
    return () => departments.setStatus(id, { isActive: true });
  },
  'employee creation': async () => {
    const body = newEmployeeBody((await department()).id);
    return () => employees.create(body);
  },
  'employee update': async () => {
    const { id } = await employee();
    return () => employees.update(id, { firstName: 'Renamed' });
  },
  'employee reassignment': () => reassignment(),
  'employee deactivation': async () => {
    const { id } = await employee();
    return () => employees.setStatus(id, { isActive: false });
  },
  'employee activation': async () => {
    const { id } = await employee({ status: 'INACTIVE' });
    return () => employees.setStatus(id, { isActive: true });
  },
};

async function expectRolledBack(send, failingAction) {
  const before = await snapshotDatabase();
  await breakAuditPersistence(failingAction);

  const failed = await send();

  expectSafeServerError(failed);
  expect(await snapshotDatabase()).toEqual(before);

  // Control: the same request succeeds once auditing works again.
  await repairAuditPersistence();
  expectSuccess(await send());
  expect(await countAuditRows()).toBeGreaterThan(0);
}

describe('business mutations are rolled back with their audit record (AC8)', () => {
  it.each(Object.keys(MUTATIONS))('AL-100 %s', async (name) => {
    await expectRolledBack(await MUTATIONS[name]());
  });

  it.each(['USER_ROLE_UPDATED', 'USER_UPDATED'])(
    'AL-101 keeps neither user event nor change when %s cannot be written',
    async (action) => {
      const { id } = await userWithSessions();

      await expectRolledBack(() => users.update(id, { name: 'Renamed', role: 'ADMIN' }), action);
    },
  );

  it.each(['EMPLOYEE_DEPARTMENT_REASSIGNED', 'EMPLOYEE_UPDATED'])(
    'AL-101 keeps neither employee event nor change when %s cannot be written',
    async (action) => {
      await expectRolledBack(await reassignment({ firstName: 'Renamed' }), action);
    },
  );
});

describe('authentication events (AC9)', () => {
  it('AL-102 issues no session when LOGIN_SUCCESS cannot be written', async () => {
    const user = await createUser();
    await breakAuditPersistence();

    const res = await login(api, user.email);

    expectSafeServerError(res);
    expect(issuedCookieNames(res)).toEqual([]);
    expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);

    await repairAuditPersistence();
    expect((await login(api, user.email)).status).toBe(200);
    expect(await countActiveTokens(user.id)).toBe(1);
  });

  it.each([
    ['an unknown email', async () => [uniqueEmail('nobody'), PASSWORD]],
    ['a wrong password', async () => [(await createUser()).email, 'Synthetic-Wrong-Pass-1!']],
    ['an inactive account', async () => [(await createUser({ status: 'INACTIVE' })).email]],
  ])('AL-103 answers 500 instead of 401 for %s', async (_label, arrange) => {
    const [email, password] = await arrange();
    await breakAuditPersistence();

    const res = await login(api, email, password);

    expectSafeServerError(res);
    expect(issuedCookieNames(res)).toEqual([]);
  });

  it('AL-104 keeps the session revoked and clears cookies when LOGOUT fails', async () => {
    const user = await createUser();
    const [session] = await seedSessions(user.id, 1);
    await breakAuditPersistence();

    const res = await logout(api, session.rawToken);

    expectSafeServerError(res);
    expectBothCookiesCleared(res);
    expect(await countActiveTokens(user.id)).toBe(0);
    expect(await countAuditRows()).toBe(0);
  });

  it('AL-105 keeps the family revoked when REFRESH_TOKEN_REUSE fails', async () => {
    const user = await createUser();
    const [session] = await seedSessions(user.id, 1);
    const rotated = await refresh(api, session.rawToken);
    await breakAuditPersistence();

    const res = await refresh(api, session.rawToken);

    expectSafeServerError(res);
    expect(issuedCookieNames(res)).toEqual([]);
    expect(await countActiveTokens(user.id)).toBe(0);
    const successor = await prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshCookie(rotated).value) },
    });
    expect(successor.revokedAt).not.toBeNull();
    expect(await countAuditRows()).toBe(0);
  });
});

describe('requests that record nothing are unaffected (AC9)', () => {
  it('AL-106 still answers normally while audit_logs rejects inserts', async () => {
    const user = await createUser();
    const [session] = await seedSessions(user.id, 1);
    await breakAuditPersistence();

    expect((await users.update(user.id, { name: user.name })).status).toBe(200);
    expectError(await users.setStatus(admin.user.id, { isActive: false }), 409, 'CONFLICT');
    expect((await users.list()).status).toBe(200);
    expect((await logout(api)).status).toBe(200);
    expect((await refresh(api, session.rawToken)).status).toBe(200);
  });
});
