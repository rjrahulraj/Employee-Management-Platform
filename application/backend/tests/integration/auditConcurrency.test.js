import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { usersClient, createAdminSession, newUserBody } from '../helpers/usersApi.js';
import { departmentsClient, createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';
import {
  event,
  storedEvents,
  expectAuditEvents,
  startBehindWriteLock,
} from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/**
 * Concurrent mutations record exactly the right number of events: AC1, AC2, AC8.
 * Writes are held back so that both requests are in flight before either commits.
 */

let api;
let admin;
let users;
let departments;
let employees;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  users = usersClient(api, admin);
  departments = departmentsClient(api, admin);
  employees = employeesClient(api, admin);
});

const byAdmin = (action, entityId, metadata = null) =>
  event(action, { actorId: admin.user.id, entityId, metadata });

async function together(table, operations) {
  const { responses, waiters } = await startBehindWriteLock(table, operations);
  // Proves the requests really overlapped.
  expect(waiters).toBeGreaterThanOrEqual(2);
  return responses;
}

const statuses = (responses) => responses.map((res) => res.status).sort();

const department = (overrides = {}) => createDepartment({ name: 'Fixture', ...overrides });
const employee = async (overrides = {}) => createEmployee((await department()).id, overrides);

it.each([
  ['users', 'USER_DEACTIVATED', () => createUser(), false, () => users],
  ['users', 'USER_ACTIVATED', () => createUser({ status: 'INACTIVE' }), true, () => users],
  ['departments', 'DEPARTMENT_DEACTIVATED', () => department(), false, () => departments],
  [
    'departments',
    'DEPARTMENT_ACTIVATED',
    () => department({ isActive: false }),
    true,
    () => departments,
  ],
  ['employees', 'EMPLOYEE_DEACTIVATED', () => employee(), false, () => employees],
  [
    'employees',
    'EMPLOYEE_ACTIVATED',
    () => employee({ status: 'INACTIVE' }),
    true,
    () => employees,
  ],
])(
  'AL-120 two identical %s status changes record one %s',
  async (table, action, arrange, isActive, client) => {
    const target = await arrange();
    const send = () => client().setStatus(target.id, { isActive });

    const responses = await together(table, [send, send]);

    expect(statuses(responses)).toEqual([200, 200]);
    await expectAuditEvents([byAdmin(action, target.id)]);
  },
);

it.each([
  [
    'user rename',
    'users',
    () => createUser(),
    (id) => users.update(id, { name: 'Renamed' }),
    'USER_UPDATED',
    { changedFields: ['name'] },
  ],
  [
    'user role change',
    'users',
    () => createUser(),
    (id) => users.update(id, { role: 'ADMIN' }),
    'USER_ROLE_UPDATED',
    { role: { from: 'HR', to: 'ADMIN' } },
  ],
  [
    'department rename',
    'departments',
    () => department(),
    (id) => departments.update(id, { name: 'Renamed' }),
    'DEPARTMENT_UPDATED',
    { changedFields: ['name'] },
  ],
  [
    'department description change',
    'departments',
    () => department(),
    (id) => departments.update(id, { description: 'New text' }),
    'DEPARTMENT_UPDATED',
    { changedFields: ['description'] },
  ],
  [
    'employee update',
    'employees',
    () => employee(),
    (id) => employees.update(id, { firstName: 'Renamed' }),
    'EMPLOYEE_UPDATED',
    { changedFields: ['firstName'] },
  ],
])(
  'AL-121 two identical requests record one event: %s',
  async (_label, table, arrange, send, action, metadata) => {
    const target = await arrange();

    const responses = await together(table, [() => send(target.id), () => send(target.id)]);

    expect(statuses(responses)).toEqual([200, 200]);
    await expectAuditEvents([byAdmin(action, target.id, metadata)]);
  },
);

it('AL-122 two identical reassignments record one event', async () => {
  const target = await employee();
  const destination = await createDepartment({ name: 'Destination' });
  const send = () => employees.update(target.id, { departmentId: destination.id });

  const responses = await together('employees', [send, send]);

  expect(statuses(responses)).toEqual([200, 200]);
  await expectAuditEvents([
    byAdmin('EMPLOYEE_DEPARTMENT_REASSIGNED', target.id, {
      departmentId: { from: target.departmentId, to: destination.id },
    }),
  ]);
});

it('AL-123 competing reassignments record a consistent from/to chain', async () => {
  const target = await employee();
  const home = target.departmentId;
  const first = await createDepartment({ name: 'First' });
  const second = await createDepartment({ name: 'Second' });

  const responses = await together('employees', [
    () => employees.update(target.id, { departmentId: first.id }),
    () => employees.update(target.id, { departmentId: second.id }),
  ]);

  expect(statuses(responses)).toEqual([200, 200]);
  const events = await storedEvents();
  expect(events).toHaveLength(2);
  const moves = events.map((item) => item.metadata.departmentId);
  const opening = moves.find((move) => move.from === home);
  const closing = moves.find((move) => move !== opening);
  expect(opening).toBeDefined();
  // The second move starts where the first one ended.
  expect(closing.from).toBe(opening.to);
  expect([opening.to, closing.to].sort()).toEqual([first.id, second.id].sort());
});

it.each([
  [
    'user',
    'users',
    () => createUser(),
    (id) => users.update(id, { name: 'Renamed' }),
    (id) => users.update(id, { email: 'moved.concurrently@example.com' }),
    'USER_UPDATED',
    ['name', 'email'],
  ],
  [
    'department',
    'departments',
    () => department(),
    (id) => departments.update(id, { name: 'Renamed' }),
    (id) => departments.update(id, { description: 'New text' }),
    'DEPARTMENT_UPDATED',
    ['name', 'description'],
  ],
  [
    'employee',
    'employees',
    () => employee(),
    (id) => employees.update(id, { firstName: 'Renamed' }),
    (id) => employees.update(id, { lastName: 'Surname' }),
    'EMPLOYEE_UPDATED',
    ['firstName', 'lastName'],
  ],
])(
  'AL-124 concurrent %s updates of different fields each record their own change',
  async (_label, table, arrange, one, two, action, fields) => {
    const target = await arrange();

    const responses = await together(table, [() => one(target.id), () => two(target.id)]);

    expect(statuses(responses)).toEqual([200, 200]);
    await expectAuditEvents(
      fields.map((field) => byAdmin(action, target.id, { changedFields: [field] })),
    );
  },
);

it('AL-125 competing user creations record one USER_CREATED', async () => {
  const body = newUserBody();
  const send = () => users.create(body);

  const responses = await together('users', [send, send]);

  expect(statuses(responses)).toEqual([201, 409]);
  const winner = responses.find((res) => res.status === 201);
  await expectAuditEvents([byAdmin('USER_CREATED', winner.body.data.id)]);
});

it('AL-125 competing department creations record one DEPARTMENT_CREATED', async () => {
  const send = () => departments.create({ name: 'Logistics' });

  const responses = await together('departments', [send, send]);

  expect(statuses(responses)).toEqual([201, 409]);
  const winner = responses.find((res) => res.status === 201);
  await expectAuditEvents([byAdmin('DEPARTMENT_CREATED', winner.body.data.id)]);
});

it('AL-125 competing employee creations record one EMPLOYEE_CREATED', async () => {
  const body = newEmployeeBody((await department()).id);
  const send = () => employees.create(body);

  const responses = await together('employees', [send, send]);

  expect(statuses(responses)).toEqual([201, 409]);
  const winner = responses.find((res) => res.status === 201);
  await expectAuditEvents([byAdmin('EMPLOYEE_CREATED', winner.body.data.id)]);
});

it('AL-126 parallel mutations of different records each record one event', async () => {
  const targets = [];
  for (let index = 0; index < 5; index += 1) {
    targets.push(await createDepartment({ name: `Parallel ${index}` }));
  }

  const responses = await Promise.all(
    targets.map((target) => departments.setStatus(target.id, { isActive: false })),
  );

  expect(statuses(responses)).toEqual([200, 200, 200, 200, 200]);
  await expectAuditEvents(targets.map((target) => byAdmin('DEPARTMENT_DEACTIVATED', target.id)));
});

// An email change locks the user row against the foreign-key check that the other
// request's audit insert makes on its actor, which can deadlock.
it('AL-127 two administrators can change each other’s email at the same time', async () => {
  const second = await createAdminSession();
  const otherUsers = usersClient(api, second);

  const responses = await together('audit_logs', [
    () => users.update(second.user.id, { email: 'second.moved@example.com' }),
    () => otherUsers.update(admin.user.id, { email: 'first.moved@example.com' }),
  ]);

  expect(statuses(responses)).toEqual([200, 200]);
  await expectAuditEvents([
    byAdmin('USER_UPDATED', second.user.id, { changedFields: ['email'] }),
    event('USER_UPDATED', {
      actorId: second.user.id,
      entityId: admin.user.id,
      metadata: { changedFields: ['email'] },
    }),
  ]);
});
