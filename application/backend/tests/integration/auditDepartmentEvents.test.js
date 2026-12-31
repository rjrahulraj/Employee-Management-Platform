import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createAdminSession, createSession, UNKNOWN_ID } from '../helpers/usersApi.js';
import { departmentsClient, createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { event, expectAuditEvents } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/** Department-management events: AC1, AC2, AC4. */

let api;
let admin;
let departments;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  departments = departmentsClient(api, admin);
});

const byAdmin = (action, entityId, metadata = null) =>
  event(action, { actorId: admin.user.id, entityId, metadata });

function expectStatus(res, status) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
}

const fixture = (overrides = {}) =>
  createDepartment({ name: 'Original', description: 'Old text', ...overrides });

it('AL-65 records DEPARTMENT_CREATED (AC1, AC2)', async () => {
  const res = await departments.create({ name: 'Logistics', description: 'Moves things' });

  expectStatus(res, 201);
  await expectAuditEvents([byAdmin('DEPARTMENT_CREATED', res.body.data.id)]);
});

it.each([
  ['a new name', { name: 'Renamed' }, ['name']],
  ['a name that differs in case only', { name: 'ORIGINAL' }, ['name']],
  ['a new description', { description: 'New text' }, ['description']],
  ['a cleared description', { description: null }, ['description']],
  ['name and description', { name: 'Renamed', description: 'New text' }, ['name', 'description']],
  ['a new name with the same description', { name: 'Renamed', description: 'Old text' }, ['name']],
])('AL-66 records DEPARTMENT_UPDATED for %s (AC1, AC4)', async (_label, body, changedFields) => {
  const department = await fixture();

  expectStatus(await departments.update(department.id, body), 200);

  await expectAuditEvents([byAdmin('DEPARTMENT_UPDATED', department.id, { changedFields })]);
});

it.each([
  ['DEPARTMENT_DEACTIVATED', true, false],
  ['DEPARTMENT_ACTIVATED', false, true],
])('AL-67 records %s (AC1, AC2)', async (action, before, isActive) => {
  const department = await fixture({ isActive: before });

  expectStatus(await departments.setStatus(department.id, { isActive }), 200);

  await expectAuditEvents([byAdmin(action, department.id)]);
});

it.each([
  ['the same name', {}, (id) => departments.update(id, { name: 'Original' })],
  ['the same name with spaces', {}, (id) => departments.update(id, { name: '  Original  ' })],
  [
    'the same name and description',
    {},
    (id) => departments.update(id, { name: 'Original', description: 'Old text' }),
  ],
  [
    'an empty description when there is none',
    { description: null },
    (id) => departments.update(id, { description: '' }),
  ],
  ['activating an active one', {}, (id) => departments.setStatus(id, { isActive: true })],
  [
    'deactivating an inactive one',
    { isActive: false },
    (id) => departments.setStatus(id, { isActive: false }),
  ],
])('AL-68 records nothing for a no-op: %s (AC1)', async (_label, overrides, send) => {
  const department = await fixture(overrides);

  expectStatus(await send(department.id), 200);

  await expectAuditEvents([]);
});

it.each([
  ['an invalid body', 400, () => departments.create({ name: '' })],
  ['no session', 401, () => departmentsClient(api).create({ name: 'Anonymous' })],
  [
    'an HR caller',
    403,
    async () =>
      departmentsClient(api, await createSession({ role: 'HR' })).create({ name: 'By HR' }),
  ],
  ['an unknown department', 404, () => departments.update(UNKNOWN_ID, { name: 'Ghost' })],
  [
    'an unknown department status',
    404,
    () => departments.setStatus(UNKNOWN_ID, { isActive: false }),
  ],
  [
    'a duplicate name on create',
    409,
    async () => departments.create({ name: (await fixture()).name }),
  ],
  [
    'a duplicate name on rename',
    409,
    async () => {
      await createDepartment({ name: 'Taken' });
      return departments.update((await fixture()).id, { name: 'taken' });
    },
  ],
  [
    'deactivation with active employees',
    409,
    async () => {
      const department = await fixture();
      await createEmployee(department.id);
      return departments.setStatus(department.id, { isActive: false });
    },
  ],
])('AL-69 records nothing for %s (%i) (AC1)', async (_label, status, send) => {
  const res = await send();

  expectStatus(res, status);
  await expectAuditEvents([]);
});
