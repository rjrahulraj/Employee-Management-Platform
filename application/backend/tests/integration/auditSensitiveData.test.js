import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import {
  PASSWORD,
  login,
  logout,
  refresh,
  accessCookie,
  refreshCookie,
} from '../helpers/authApi.js';
import { usersClient, createAdminSession, newUserBody } from '../helpers/usersApi.js';
import { departmentsClient } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';
import { auditClient, auditRows } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/**
 * AC4, FR11: after every kind of event, neither the stored rows nor the API
 * response contain a name, email, phone, password, hash, token or other value
 * sent by a caller. All values are distinctive, so a match cannot be accidental.
 */

const ALLOWED_METADATA_KEYS = ['changedFields', 'departmentId', 'role'];

let api;
let admin;
let secrets;

function ok(res, status = 200) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res;
}

/** Remembers the tokens a response issued, so they can be searched for later. */
function keepTokens(res) {
  for (const cookie of [accessCookie(res), refreshCookie(res)]) {
    if (cookie?.value) secrets.add(cookie.value);
  }
  return res;
}

/** Drives every audited operation once. */
async function runEveryOperation() {
  const user = await createUser({
    name: 'Qzx Login Person',
    email: 'qzx.login@example.com',
  });
  for (const value of [user.name, user.email, PASSWORD, admin.user.name, admin.user.email]) {
    secrets.add(value);
  }

  secrets.add('qzx.unknown@example.com').add('Qzx-Wrong-Pass-1!');
  ok(await login(api, 'qzx.unknown@example.com', 'Qzx-Wrong-Pass-1!'), 401);
  ok(await login(api, user.email, 'Qzx-Wrong-Pass-1!'), 401);

  const signedIn = keepTokens(ok(await login(api, user.email)));
  const rotated = keepTokens(ok(await refresh(api, refreshCookie(signedIn).value)));
  ok(await refresh(api, refreshCookie(signedIn).value), 401);
  const again = keepTokens(ok(await login(api, user.email)));
  ok(await logout(api, refreshCookie(again).value));
  expect(refreshCookie(rotated).value).toBeTruthy();

  const users = usersClient(api, admin);
  const userBody = newUserBody({
    name: 'Qzx Created Person',
    email: 'qzx.created@example.com',
    password: 'Qzx-Create-Pass-1!',
  });
  const created = ok(await users.create(userBody), 201).body.data;
  ok(
    await users.update(created.id, {
      name: 'Qzx Renamed Person',
      email: 'qzx.renamed@example.com',
      role: 'ADMIN',
    }),
  );
  ok(await users.setStatus(created.id, { isActive: false }));
  ok(await users.setStatus(created.id, { isActive: true }));
  for (const value of [
    userBody.name,
    userBody.email,
    userBody.password,
    'Qzx Renamed Person',
    'qzx.renamed@example.com',
  ]) {
    secrets.add(value);
  }

  const departments = departmentsClient(api, admin);
  const first = ok(
    await departments.create({ name: 'Qzx Alpha', description: 'Qzx private note' }),
    201,
  ).body.data;
  const second = ok(await departments.create({ name: 'Qzx Beta' }), 201).body.data;
  ok(await departments.update(first.id, { name: 'Qzx Gamma', description: 'Qzx other note' }));
  for (const value of ['Qzx Alpha', 'Qzx private note', 'Qzx Gamma', 'Qzx other note']) {
    secrets.add(value);
  }

  const employees = employeesClient(api, admin);
  const employeeBody = newEmployeeBody(first.id, {
    firstName: 'Qzxfirst',
    lastName: 'Qzxlast',
    email: 'qzx.employee@example.com',
    phone: '+915550001111',
    designation: 'Qzx Designation',
  });
  const hired = ok(await employees.create(employeeBody), 201).body.data;
  ok(
    await employees.update(hired.id, {
      departmentId: second.id,
      firstName: 'Qzxnewfirst',
      lastName: 'Qzxnewlast',
      email: 'qzx.employee.new@example.com',
      phone: '+915550002222',
      designation: 'Qzx New Designation',
    }),
  );
  ok(await employees.setStatus(hired.id, { isActive: false }));
  ok(await employees.setStatus(hired.id, { isActive: true }));
  ok(await employees.setStatus(hired.id, { isActive: false }));
  ok(await departments.setStatus(second.id, { isActive: false }));
  ok(await departments.setStatus(second.id, { isActive: true }));
  for (const value of [
    'Qzxfirst',
    'Qzxlast',
    'qzx.employee@example.com',
    '+915550001111',
    'Qzx Designation',
    'Qzxnewfirst',
    'Qzxnewlast',
    'qzx.employee.new@example.com',
    '+915550002222',
    'Qzx New Designation',
  ]) {
    secrets.add(value);
  }

  // Stored hashes must not appear either.
  for (const { passwordHash } of await prisma.user.findMany()) secrets.add(passwordHash);
  for (const { tokenHash } of await prisma.refreshToken.findMany()) secrets.add(tokenHash);
  secrets.add(admin.accessToken).add(admin.refreshToken);
}

function expectNoSecrets(text) {
  const leaked = [...secrets].filter((value) => text.toLowerCase().includes(value.toLowerCase()));
  expect(leaked).toEqual([]);
}

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  secrets = new Set();
  admin = await createAdminSession({ name: 'Qzx Administrator' });
  await runEveryOperation();
});

it('AL-90 stores no sensitive or personal value in any audit row (AC4, AC10)', async () => {
  const rows = await auditRows();

  // Guards against passing only because nothing was written.
  const actions = [...new Set(rows.map((row) => row.action))].sort();
  expect(actions).toEqual([
    'DEPARTMENT_ACTIVATED',
    'DEPARTMENT_CREATED',
    'DEPARTMENT_DEACTIVATED',
    'DEPARTMENT_UPDATED',
    'EMPLOYEE_ACTIVATED',
    'EMPLOYEE_CREATED',
    'EMPLOYEE_DEACTIVATED',
    'EMPLOYEE_DEPARTMENT_REASSIGNED',
    'EMPLOYEE_UPDATED',
    'LOGIN_FAILED',
    'LOGIN_SUCCESS',
    'LOGOUT',
    'REFRESH_TOKEN_REUSE',
    'USER_ACTIVATED',
    'USER_CREATED',
    'USER_DEACTIVATED',
    'USER_ROLE_UPDATED',
    'USER_UPDATED',
  ]);
  expectNoSecrets(JSON.stringify(rows));
});

it('AL-91 uses only allowlisted metadata keys, and only on change events (AC4)', async () => {
  const rows = await auditRows();

  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    if (/_(ROLE_UPDATED|UPDATED|REASSIGNED)$/.test(row.action)) {
      const keys = Object.keys(row.metadata);
      expect(keys).toHaveLength(1);
      expect(ALLOWED_METADATA_KEYS).toContain(keys[0]);
    } else {
      expect(row.metadata, row.action).toBeNull();
    }
  }
});

it('AL-92 returns no sensitive or personal value from the API (AC4, AC5)', async () => {
  const res = ok(await auditClient(api, admin).list({ limit: 100 }));

  expect(res.body.data.length).toBeGreaterThan(0);
  expect(res.body.meta.total).toBe(res.body.data.length);
  expectNoSecrets(JSON.stringify(res.body));
});
