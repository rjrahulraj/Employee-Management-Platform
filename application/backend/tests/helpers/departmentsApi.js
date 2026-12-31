import { expect, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { prisma } from './db.js';
import { CSRF_HEADER } from './auth.js';

/**
 * Helpers for the Feature 06 (Department Management) endpoints. Nothing here
 * imports department source files, so a suite that only drives HTTP does not
 * depend on any internal module name.
 */

export const DEPARTMENTS_URL = '/api/v1/departments';

/** Spec section 6. Sorted. */
export const DEPARTMENT_FIELDS = [
  'createdAt',
  'description',
  'id',
  'isActive',
  'name',
  'updatedAt',
];

let counter = 0;

function next() {
  counter += 1;
  return counter;
}

/**
 * Binds the department endpoints to a session. Unsafe methods carry the CSRF
 * header. Pass no session to send unauthenticated requests.
 * @param {import('supertest').Agent} api
 * @param {{ header: string }} [session]
 */
export function departmentsClient(api, session) {
  const signed = (req) => (session ? req.set('Cookie', session.header) : req);
  return {
    list: (query = {}) => signed(api.get(DEPARTMENTS_URL)).query(query),
    get: (id) => signed(api.get(`${DEPARTMENTS_URL}/${id}`)),
    create: (body) => signed(api.post(DEPARTMENTS_URL).set(CSRF_HEADER)).send(body),
    update: (id, body) => signed(api.patch(`${DEPARTMENTS_URL}/${id}`).set(CSRF_HEADER)).send(body),
    setStatus: (id, body) =>
      signed(api.patch(`${DEPARTMENTS_URL}/${id}/status`).set(CSRF_HEADER)).send(body),
    remove: (id) => signed(api.delete(`${DEPARTMENTS_URL}/${id}`).set(CSRF_HEADER)),
  };
}

// ---------------------------------------------------------------------------
// Fixtures (synthetic data only)
// ---------------------------------------------------------------------------

export function createDepartment(overrides = {}) {
  return prisma.department.create({ data: { name: `Fixture Dept ${next()}`, ...overrides } });
}

/** Data for an employee row. Employee APIs do not exist yet, so tests write rows directly. */
export function employeeData(departmentId, overrides = {}) {
  const suffix = `${Date.now()}${next()}`;
  return {
    employeeCode: `E${suffix}`.slice(-20),
    firstName: 'Synthetic',
    lastName: 'Employee',
    email: `dept-employee-${suffix}@example.com`,
    departmentId,
    designation: 'Engineer',
    joiningDate: new Date('2024-01-01'),
    ...overrides,
  };
}

export function createEmployee(departmentId, overrides = {}) {
  return prisma.employee.create({ data: employeeData(departmentId, overrides) });
}

export function findDepartment(id) {
  return prisma.department.findUnique({ where: { id } });
}

export function countActiveEmployees(departmentId) {
  return prisma.employee.count({ where: { departmentId, status: 'ACTIVE' } });
}

// ---------------------------------------------------------------------------
// Response assertions
// ---------------------------------------------------------------------------

/** Asserts an object exposes exactly the approved department fields. */
export function expectPublicDepartment(data, expected = {}) {
  expect(data).toBeTypeOf('object');
  expect(Object.keys(data).sort()).toEqual(DEPARTMENT_FIELDS);
  expect(data.isActive).toBeTypeOf('boolean');
  expect(Number.isNaN(Date.parse(data.createdAt))).toBe(false);
  expect(Number.isNaN(Date.parse(data.updatedAt))).toBe(false);
  expect(data).toMatchObject(expected);
}

/** Asserts a successful single-department response. */
export function expectDepartment(res, expected = {}, status = 200) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(res.body.success).toBe(true);
  expect(res.body.message).toBeTypeOf('string');
  expect(res.body.meta).toBeUndefined();
  expectPublicDepartment(res.body.data, expected);
}

/** Asserts no column, index or ORM names appear anywhere in the body (FR10). */
export function expectNoInternals(res) {
  expect(JSON.stringify(res.body)).not.toMatch(
    /departments_name|lower\(|is_active|created_at|updated_at|prisma|P2002/i,
  );
}

// ---------------------------------------------------------------------------
// Deterministic concurrency (same technique as helpers/locks.js)
// ---------------------------------------------------------------------------

/**
 * Opens a transaction on a separate connection pool, runs `acquire` to take
 * locks, and keeps the transaction open while `body` runs.
 *
 * `commit(finalStep)` optionally runs one more step inside the held transaction,
 * then commits it. The transaction is always committed when `body` returns.
 *
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<unknown>} acquire
 * @param {(context: { observer: PrismaClient, holderPid: number,
 *   commit: (finalStep?: Function) => Promise<void> }) => Promise<any>} body
 */
export async function withHeldTransaction(acquire, body) {
  // Separate pool, so holding a lock cannot starve the code under test.
  const observer = new PrismaClient();

  let markReady;
  let release;
  const ready = new Promise((resolve) => {
    markReady = resolve;
  });
  const released = new Promise((resolve) => {
    release = resolve;
  });

  try {
    const holder = observer.$transaction(
      async (tx) => {
        await acquire(tx);
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
        markReady(pid);
        const finalStep = await released;
        if (finalStep) await finalStep(tx);
      },
      { timeout: 10000 },
    );
    const holderPid = await Promise.race([ready, holder]);

    const commit = async (finalStep) => {
      release(finalStep);
      await holder;
    };

    try {
      return await body({ observer, holderPid, commit });
    } finally {
      await commit();
    }
  } finally {
    await observer.$disconnect();
  }
}

/** Starts an operation immediately and records whether it has settled. */
export function track(operation) {
  const state = { settled: false, promise: null };
  state.promise = Promise.resolve(operation()).finally(() => {
    state.settled = true;
  });
  // The caller awaits `promise` later; this only avoids an unhandled rejection meanwhile.
  state.promise.catch(() => {});
  return state;
}

/**
 * Waits until some backend is blocked by the given backend, or the tracked
 * operation settles without ever being blocked.
 * @returns {Promise<number|null>} pid of the blocked backend, or null
 */
export async function waitForBlockedBy(observer, pid, operation) {
  let blockedPid = null;
  await vi
    .waitFor(
      async () => {
        const rows = await observer.$queryRaw`
          SELECT pid::int AS pid FROM pg_stat_activity
          WHERE datname = current_database() AND ${pid}::int = ANY(pg_blocking_pids(pid))`;
        blockedPid = rows[0]?.pid ?? null;
        expect(blockedPid !== null || operation.settled).toBe(true);
      },
      { timeout: 3000, interval: 10 },
    )
    .catch(() => {});
  return blockedPid;
}

/**
 * Starts all operations while writes and row locks on `departments` are blocked
 * (plain reads still work), so every "is this name free?" check happens before
 * any of them can write. This forces the worst-case interleaving.
 *
 * @param {Array<() => PromiseLike<any>>} operations
 * @returns {Promise<{ responses: any[], waiters: number }>} `waiters` is how many
 *   backends were queued on a lock at release time; callers assert it to prove
 *   the requests really overlapped.
 */
export function startBehindDepartmentTableLock(operations) {
  return withHeldTransaction(
    (tx) => tx.$executeRawUnsafe('LOCK TABLE departments IN EXCLUSIVE MODE'),
    async ({ observer, commit }) => {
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
    },
  );
}
