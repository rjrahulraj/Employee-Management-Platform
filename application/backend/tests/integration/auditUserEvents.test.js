import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { me } from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  createSession,
  newUserBody,
  uniqueEmail,
  UNKNOWN_ID,
} from '../helpers/usersApi.js';
import { departmentsClient } from '../helpers/departmentsApi.js';
import { employeesClient } from '../helpers/employeesApi.js';
import { dashboardClient } from '../helpers/dashboardApi.js';
import { event, expectAuditEvents } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/** User-management events: AC1, AC2, AC4. Reads record nothing. */

let api;
let admin;
let users;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  users = usersClient(api, admin);
});

const byAdmin = (action, entityId, metadata = null) =>
  event(action, { actorId: admin.user.id, entityId, metadata });

function expectStatus(res, status) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
}

it('AL-50 records USER_CREATED for the new user (AC1, AC2)', async () => {
  const res = await users.create(newUserBody());

  expectStatus(res, 201);
  await expectAuditEvents([byAdmin('USER_CREATED', res.body.data.id)]);
});

it.each([
  ['the name', () => ({ name: 'Renamed Person' }), ['name']],
  ['the email', () => ({ email: uniqueEmail('moved') }), ['email']],
  [
    'name and email',
    () => ({ name: 'Renamed Person', email: uniqueEmail('moved') }),
    ['name', 'email'],
  ],
])('AL-51 records USER_UPDATED naming %s (AC1, AC4)', async (_label, body, changedFields) => {
  const target = await createUser();

  expectStatus(await users.update(target.id, body()), 200);

  await expectAuditEvents([byAdmin('USER_UPDATED', target.id, { changedFields })]);
});

it('AL-52 lists only the fields whose value really changed (AC2)', async () => {
  const target = await createUser();

  // The email is normalized to lower case, so this resends the current one.
  const res = await users.update(target.id, {
    name: 'Renamed Person',
    email: `  ${target.email.toUpperCase()} `,
    role: target.role,
  });

  expectStatus(res, 200);
  await expectAuditEvents([byAdmin('USER_UPDATED', target.id, { changedFields: ['name'] })]);
});

it.each([
  ['HR', 'ADMIN'],
  ['ADMIN', 'HR'],
])('AL-53 records only USER_ROLE_UPDATED from %s to %s (AC1, AC2)', async (from, to) => {
  const target = await createUser({ role: from });

  expectStatus(await users.update(target.id, { role: to }), 200);

  await expectAuditEvents([byAdmin('USER_ROLE_UPDATED', target.id, { role: { from, to } })]);
});

it('AL-54 records both events when the role and other fields change (AC1)', async () => {
  const target = await createUser();

  const res = await users.update(target.id, {
    name: 'Renamed Person',
    email: uniqueEmail('moved'),
    role: 'ADMIN',
  });

  expectStatus(res, 200);
  await expectAuditEvents([
    byAdmin('USER_ROLE_UPDATED', target.id, { role: { from: 'HR', to: 'ADMIN' } }),
    byAdmin('USER_UPDATED', target.id, { changedFields: ['name', 'email'] }),
  ]);
});

it.each([
  ['USER_DEACTIVATED', 'ACTIVE', false],
  ['USER_ACTIVATED', 'INACTIVE', true],
])('AL-55 records %s (AC1, AC2)', async (action, status, isActive) => {
  const target = await createUser({ status });

  expectStatus(await users.setStatus(target.id, { isActive }), 200);

  await expectAuditEvents([byAdmin(action, target.id)]);
});

it('AL-56 names the requester as actor, not the affected user (AC2)', async () => {
  const other = await createAdminSession();
  const target = await createUser();

  expectStatus(await usersClient(api, other).update(target.id, { name: 'By Other' }), 200);

  await expectAuditEvents([
    event('USER_UPDATED', {
      actorId: other.user.id,
      entityId: target.id,
      metadata: { changedFields: ['name'] },
    }),
  ]);
});

it('AL-57 records an administrator demoting themselves (AC2)', async () => {
  await createUser({ role: 'ADMIN' });

  expectStatus(await users.update(admin.user.id, { role: 'HR' }), 200);

  await expectAuditEvents([
    byAdmin('USER_ROLE_UPDATED', admin.user.id, { role: { from: 'ADMIN', to: 'HR' } }),
  ]);
});

it.each([
  ['the same name', (target) => users.update(target.id, { name: target.name })],
  ['the same email in another case', (t) => users.update(t.id, { email: t.email.toUpperCase() })],
  ['the same role', (target) => users.update(target.id, { role: target.role })],
  ['activating an active user', (target) => users.setStatus(target.id, { isActive: true })],
])('AL-58 records nothing for a no-op: %s (AC1)', async (_label, send) => {
  const target = await createUser();

  expectStatus(await send(target), 200);

  await expectAuditEvents([]);
});

it('AL-58 records nothing when deactivating an inactive user (AC1)', async () => {
  const target = await createUser({ status: 'INACTIVE' });

  expectStatus(await users.setStatus(target.id, { isActive: false }), 200);

  await expectAuditEvents([]);
});

it.each([
  ['an invalid body', 400, () => users.create({ name: 'Incomplete' })],
  ['an invalid id', 400, () => users.update('not-a-uuid', { name: 'X' })],
  ['no session', 401, () => usersClient(api).create(newUserBody())],
  [
    'an HR caller',
    403,
    async () => usersClient(api, await createSession({ role: 'HR' })).create(newUserBody()),
  ],
  ['an unknown user', 404, () => users.update(UNKNOWN_ID, { name: 'Ghost' })],
  ['an unknown user status', 404, () => users.setStatus(UNKNOWN_ID, { isActive: false })],
  [
    'a duplicate email on create',
    409,
    async () => users.create(newUserBody({ email: (await createUser()).email })),
  ],
  [
    'a duplicate email on update',
    409,
    async () => {
      const [first, second] = [await createUser(), await createUser()];
      return users.update(first.id, { email: second.email, name: 'Never Saved' });
    },
  ],
  ['self-deactivation', 409, () => users.setStatus(admin.user.id, { isActive: false })],
  ['demoting the last administrator', 409, () => users.update(admin.user.id, { role: 'HR' })],
])('AL-59 records nothing for %s (%i) (AC1)', async (_label, status, send) => {
  const res = await send();

  expectStatus(res, status);
  await expectAuditEvents([]);
});

it('AL-60 records nothing for read requests (AC1)', async () => {
  const target = await createUser();

  for (const read of [
    () => users.list(),
    () => users.get(target.id),
    () => departmentsClient(api, admin).list(),
    () => employeesClient(api, admin).list(),
    () => dashboardClient(api, admin).overview(),
    () => me(api, admin.accessToken),
  ]) {
    expectStatus(await read(), 200);
  }

  await expectAuditEvents([]);
});
