import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createAdminSession, createSession, UNKNOWN_ID } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';
import { event, expectAuditEvents } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/** Employee-management events: AC1, AC2, AC4. */

let api;
let admin;
let employees;
let department;
let other;
let closed;
let employee;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  employees = employeesClient(api, admin);
  department = await createDepartment({ name: 'Home' });
  other = await createDepartment({ name: 'Other' });
  closed = await createDepartment({ name: 'Closed', isActive: false });
  employee = await createEmployee(department.id);
});

const byAdmin = (action, entityId, metadata = null) =>
  event(action, { actorId: admin.user.id, entityId, metadata });

function expectStatus(res, status) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
}

/** A PATCH body that resends every current value. */
const currentValues = (row) => ({
  firstName: row.firstName,
  lastName: row.lastName,
  email: row.email,
  phone: row.phone,
  departmentId: row.departmentId,
  designation: row.designation,
  dateOfJoining: row.joiningDate.toISOString().slice(0, 10),
});

const newValues = {
  firstName: 'Changed',
  lastName: 'Person',
  email: 'changed.person@example.com',
  phone: '+919999999999',
  designation: 'Architect',
  dateOfJoining: '2025-02-03',
};

const reassigned = (id) =>
  byAdmin('EMPLOYEE_DEPARTMENT_REASSIGNED', id, {
    departmentId: { from: department.id, to: other.id },
  });

it('AL-75 records EMPLOYEE_CREATED with the HR caller as actor (AC1, AC2)', async () => {
  const hr = await createSession({ role: 'HR' });

  const res = await employeesClient(api, hr).create(newEmployeeBody(department.id));

  expectStatus(res, 201);
  await expectAuditEvents([
    event('EMPLOYEE_CREATED', { actorId: hr.user.id, entityId: res.body.data.id }),
  ]);
});

it.each(Object.keys(newValues))(
  'AL-76 records EMPLOYEE_UPDATED naming %s (AC1, AC4)',
  async (field) => {
    expectStatus(await employees.update(employee.id, { [field]: newValues[field] }), 200);

    await expectAuditEvents([byAdmin('EMPLOYEE_UPDATED', employee.id, { changedFields: [field] })]);
  },
);

it('AL-76 records EMPLOYEE_UPDATED when a phone number is cleared (AC1)', async () => {
  const withPhone = await createEmployee(department.id, { phone: '+911111111111' });

  expectStatus(await employees.update(withPhone.id, { phone: null }), 200);

  await expectAuditEvents([
    byAdmin('EMPLOYEE_UPDATED', withPhone.id, { changedFields: ['phone'] }),
  ]);
});

it('AL-77 lists only the fields whose value really changed (AC2)', async () => {
  const res = await employees.update(employee.id, {
    ...currentValues(employee),
    firstName: 'Changed',
    designation: 'Architect',
  });

  expectStatus(res, 200);
  await expectAuditEvents([
    byAdmin('EMPLOYEE_UPDATED', employee.id, { changedFields: ['firstName', 'designation'] }),
  ]);
});

it('AL-78 records only the reassignment when just the department changes (AC1, AC2)', async () => {
  expectStatus(await employees.update(employee.id, { departmentId: other.id }), 200);

  await expectAuditEvents([reassigned(employee.id)]);
});

it('AL-79 records both events when the department and other fields change (AC1)', async () => {
  const res = await employees.update(employee.id, { departmentId: other.id, ...newValues });

  expectStatus(res, 200);
  await expectAuditEvents([
    reassigned(employee.id),
    byAdmin('EMPLOYEE_UPDATED', employee.id, { changedFields: Object.keys(newValues) }),
  ]);
});

it('AL-80 records no reassignment when the current department is resent (AC1)', async () => {
  const res = await employees.update(employee.id, {
    departmentId: department.id.toUpperCase(),
    lastName: 'Person',
  });

  expectStatus(res, 200);
  await expectAuditEvents([
    byAdmin('EMPLOYEE_UPDATED', employee.id, { changedFields: ['lastName'] }),
  ]);
});

it.each([
  ['EMPLOYEE_DEACTIVATED', 'ACTIVE', false],
  ['EMPLOYEE_ACTIVATED', 'INACTIVE', true],
])('AL-81 records %s (AC1, AC2)', async (action, status, isActive) => {
  const target = await createEmployee(department.id, { status });

  expectStatus(await employees.setStatus(target.id, { isActive }), 200);

  await expectAuditEvents([byAdmin(action, target.id)]);
});

it.each([
  ['every current value', () => employees.update(employee.id, currentValues(employee))],
  [
    'the same email in another case',
    () => employees.update(employee.id, { email: employee.email.toUpperCase() }),
  ],
  [
    'the same name with spaces',
    () => employees.update(employee.id, { firstName: `  ${employee.firstName}  ` }),
  ],
  ['a null phone that is already null', () => employees.update(employee.id, { phone: null })],
  ['activating an active employee', () => employees.setStatus(employee.id, { isActive: true })],
  [
    'deactivating an inactive employee',
    async () => {
      const inactive = await createEmployee(department.id, { status: 'INACTIVE' });
      return employees.setStatus(inactive.id, { isActive: false });
    },
  ],
])('AL-82 records nothing for a no-op: %s (AC1)', async (_label, send) => {
  expectStatus(await send(), 200);

  await expectAuditEvents([]);
});

it.each([
  ['an invalid body', 400, () => employees.create({ firstName: 'Incomplete' })],
  ['an employee code change', 400, () => employees.update(employee.id, { employeeCode: 'NEW' })],
  ['no session', 401, () => employeesClient(api).create(newEmployeeBody(department.id))],
  ['an unknown employee', 404, () => employees.update(UNKNOWN_ID, { firstName: 'Ghost' })],
  ['an unknown employee status', 404, () => employees.setStatus(UNKNOWN_ID, { isActive: false })],
  ['create in an unknown department', 404, () => employees.create(newEmployeeBody(UNKNOWN_ID))],
  [
    'reassignment to an unknown department',
    404,
    () => employees.update(employee.id, { departmentId: UNKNOWN_ID, firstName: 'Never' }),
  ],
  [
    'a duplicate code',
    409,
    () => employees.create(newEmployeeBody(department.id, { employeeCode: employee.employeeCode })),
  ],
  [
    'a duplicate email on create',
    409,
    () => employees.create(newEmployeeBody(department.id, { email: employee.email })),
  ],
  [
    'a duplicate email on update',
    409,
    async () => {
      const second = await createEmployee(department.id);
      return employees.update(employee.id, { email: second.email, departmentId: other.id });
    },
  ],
  ['create in an inactive department', 409, () => employees.create(newEmployeeBody(closed.id))],
  [
    'reassignment to an inactive department',
    409,
    () => employees.update(employee.id, { departmentId: closed.id, firstName: 'Never' }),
  ],
  [
    'reactivation in an inactive department',
    409,
    async () => {
      const stranded = await createEmployee(closed.id, { status: 'INACTIVE' });
      return employees.setStatus(stranded.id, { isActive: true });
    },
  ],
])('AL-83 records nothing for %s (%i) (AC1)', async (_label, status, send) => {
  const res = await send();

  expectStatus(res, status);
  await expectAuditEvents([]);
});
