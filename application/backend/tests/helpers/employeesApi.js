import { expect, vi } from 'vitest';
import { prisma } from './db.js';
import { CSRF_HEADER } from './auth.js';
import { withHeldTransaction, track } from './departmentsApi.js';

/**
 * Helpers for the Feature 07 (Employee Management) endpoints. Nothing here
 * imports employee source files, so a suite that only drives HTTP does not
 * depend on any internal module name. Fixture rows are created with
 * createDepartment()/createEmployee() from departmentsApi.js.
 */

export const EMPLOYEES_URL = '/api/v1/employees';

/** Spec section 6. Sorted. */
export const EMPLOYEE_FIELDS = [
  'createdAt',
  'dateOfJoining',
  'department',
  'departmentId',
  'designation',
  'email',
  'employeeCode',
  'firstName',
  'id',
  'isActive',
  'lastName',
  'phone',
  'updatedAt',
];

/** The approved department summary. Sorted. */
export const DEPARTMENT_SUMMARY_FIELDS = ['id', 'isActive', 'name'];

/**
 * Binds the employee endpoints to a session. Unsafe methods carry the CSRF
 * header. Pass no session to send unauthenticated requests.
 * @param {import('supertest').Agent} api
 * @param {{ header: string }} [session]
 */
export function employeesClient(api, session) {
  const signed = (req) => (session ? req.set('Cookie', session.header) : req);
  return {
    list: (query = {}) => signed(api.get(EMPLOYEES_URL)).query(query),
    get: (id) => signed(api.get(`${EMPLOYEES_URL}/${id}`)),
    create: (body) => signed(api.post(EMPLOYEES_URL).set(CSRF_HEADER)).send(body),
    update: (id, body) => signed(api.patch(`${EMPLOYEES_URL}/${id}`).set(CSRF_HEADER)).send(body),
    setStatus: (id, body) =>
      signed(api.patch(`${EMPLOYEES_URL}/${id}/status`).set(CSRF_HEADER)).send(body),
    remove: (id) => signed(api.delete(`${EMPLOYEES_URL}/${id}`).set(CSRF_HEADER)),
  };
}

// ---------------------------------------------------------------------------
// Fixtures (synthetic data only)
// ---------------------------------------------------------------------------

let counter = 0;

/** A valid POST /employees body with a unique code and email. */
export function newEmployeeBody(departmentId, overrides = {}) {
  counter += 1;
  return {
    employeeCode: `API-${counter}`,
    firstName: 'John',
    lastName: 'Doe',
    email: `employee-${Date.now()}-${counter}@example.com`,
    phone: '+911234567890',
    departmentId,
    designation: 'Software Engineer',
    dateOfJoining: '2026-01-15',
    ...overrides,
  };
}

export function findEmployee(id) {
  return prisma.employee.findUnique({ where: { id } });
}

/** The invariant of AC7: this must always be 0. */
export function countActiveEmployeesInInactiveDepartments() {
  return prisma.employee.count({ where: { status: 'ACTIVE', department: { isActive: false } } });
}

// ---------------------------------------------------------------------------
// Response assertions
// ---------------------------------------------------------------------------

/** The API representation of an employee row and its department row. */
export function toApiEmployee(row, department) {
  return {
    id: row.id,
    employeeCode: row.employeeCode,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    designation: row.designation,
    dateOfJoining: row.joiningDate.toISOString().slice(0, 10),
    isActive: row.status === 'ACTIVE',
    departmentId: row.departmentId,
    department: { id: department.id, name: department.name, isActive: department.isActive },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Asserts an object exposes exactly the approved employee fields. */
export function expectPublicEmployee(data, expected = {}) {
  expect(data).toBeTypeOf('object');
  expect(Object.keys(data).sort()).toEqual(EMPLOYEE_FIELDS);
  expect(Object.keys(data.department).sort()).toEqual(DEPARTMENT_SUMMARY_FIELDS);
  expect(data.department.id).toBe(data.departmentId);
  expect(data.isActive).toBeTypeOf('boolean');
  expect(data.department.isActive).toBeTypeOf('boolean');
  expect(data.dateOfJoining).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(Number.isNaN(Date.parse(data.createdAt))).toBe(false);
  expect(Number.isNaN(Date.parse(data.updatedAt))).toBe(false);
  expect(data).toMatchObject(expected);
}

/** Asserts a successful single-employee response. */
export function expectEmployee(res, expected = {}, status = 200) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.success).toBe(true);
  expect(res.body.message).toBeTypeOf('string');
  expect(res.body.meta).toBeUndefined();
  expectPublicEmployee(res.body.data, expected);
}

/** Asserts no column, constraint, SQL or ORM names appear in an error body (AC10). */
export function expectNoEmployeeInternals(res) {
  expect(JSON.stringify(res.body)).not.toMatch(
    /employee_code|employees_|first_name|last_name|joining_date|joiningDate|department_id|is_active|created_at|updated_at|prisma|P20\d\d|SELECT |INSERT |UPDATE /,
  );
}

// ---------------------------------------------------------------------------
// Deterministic concurrency
// ---------------------------------------------------------------------------

/**
 * Blocks every write to `employees` until the transaction ends. SHARE mode still
 * allows reads and row locks (SELECT ... FOR UPDATE), so the code under test
 * stalls exactly at its write, whatever order it takes its row locks in.
 */
export function holdEmployeeWrites(tx) {
  return tx.$executeRawUnsafe('LOCK TABLE employees IN SHARE MODE');
}

/** Same for `departments`: a deactivation stalls after locking its row, before committing. */
export function holdDepartmentWrites(tx) {
  return tx.$executeRawUnsafe('LOCK TABLE departments IN SHARE MODE');
}

/**
 * Starts all operations while employee writes are blocked, so every "is this
 * code/email free?" check happens before any of them can write.
 *
 * @param {Array<() => PromiseLike<any>>} operations
 * @returns {Promise<{ responses: any[], waiters: number }>} `waiters` is how many
 *   backends were queued on a lock at release time; callers assert it to prove
 *   the requests really overlapped.
 */
export function startBehindEmployeeWriteLock(operations) {
  return withHeldTransaction(holdEmployeeWrites, async ({ observer, commit }) => {
    const pending = operations.map(track);
    let waiters = 0;
    await vi
      .waitFor(
        async () => {
          const [row] = await observer.$queryRaw`
            SELECT count(*)::int AS count FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`;
          waiters = row.count;
          expect(waiters >= pending.length || pending.every((p) => p.settled)).toBe(true);
        },
        // Kept below Prisma's default 5 s transaction timeout.
        { timeout: 1500, interval: 10 },
      )
      .catch(() => {});
    await commit();
    return { responses: await Promise.all(pending.map((p) => p.promise)), waiters };
  });
}
