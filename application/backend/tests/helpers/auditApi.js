import { expect, vi } from 'vitest';
import { prisma } from './db.js';
import { withHeldTransaction, track } from './departmentsApi.js';

/**
 * Helpers for the Feature 10 (Audit Logging) suites. Nothing here imports audit
 * source files, so suites that drive HTTP depend only on the API contract and
 * the audit_logs table.
 *
 * Case IDs (AL-xx) refer to docs/testing/test-cases/backend/10-audit-logging.md.
 */

export const AUDIT_URL = '/api/v1/audit-logs';

export const AUDIT_MESSAGE = 'Audit logs retrieved successfully';

/** Fields of one item in the retrieval response. Sorted. */
export const AUDIT_FIELDS = [
  'action',
  'actorId',
  'createdAt',
  'entityId',
  'entityType',
  'id',
  'metadata',
  'outcome',
];

const FAILURE_ACTIONS = new Set(['LOGIN_FAILED', 'REFRESH_TOKEN_REUSE']);

// Authentication events (LOGIN_*, LOGOUT, REFRESH_TOKEN_REUSE) are about a user.
function entityTypeOf(action) {
  if (action.startsWith('DEPARTMENT_')) return 'DEPARTMENT';
  if (action.startsWith('EMPLOYEE_')) return 'EMPLOYEE';
  return 'USER';
}

/**
 * The expected stored form of one event. Entity type and outcome follow from the
 * action.
 * @param {string} action
 * @param {{ actorId?: string|null, entityId?: string|null, metadata?: object|null }} [fields]
 */
export function event(action, { actorId = null, entityId = null, metadata = null } = {}) {
  return {
    actorId,
    action,
    entityType: entityTypeOf(action),
    entityId,
    outcome: FAILURE_ACTIONS.has(action) ? 'FAILURE' : 'SUCCESS',
    metadata,
  };
}

// The order of changedFields is not significant.
function canonicalMetadata(metadata) {
  if (!metadata?.changedFields) return metadata ?? null;
  return { ...metadata, changedFields: [...metadata.changedFields].sort() };
}

// jsonb does not preserve key order, so keys are sorted before comparing as text.
function stableText(value) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}

// Events written by one request may share a timestamp, so they are compared as a set.
function canonical(events) {
  return events
    .map((item) => ({ ...item, metadata: canonicalMetadata(item.metadata) }))
    .sort((a, b) => stableText(a).localeCompare(stableText(b)));
}

export function auditRows() {
  return prisma.auditLog.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
}

export function countAuditRows(where) {
  return prisma.auditLog.count({ where });
}

/** Every stored event in comparable form. */
export async function storedEvents() {
  const rows = await auditRows();
  return canonical(
    rows.map((row) => ({
      actorId: row.userId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      outcome: row.outcome,
      metadata: row.metadata,
    })),
  );
}

/** Asserts audit_logs holds exactly these events, no more and no fewer. */
export async function expectAuditEvents(expected) {
  expect(await storedEvents()).toEqual(canonical(expected));
}

/** Inserts one audit row directly, for retrieval tests. */
export function seedAuditLog(overrides = {}) {
  return prisma.auditLog.create({
    data: {
      userId: null,
      action: 'LOGIN_FAILED',
      entityType: 'USER',
      entityId: null,
      outcome: 'FAILURE',
      ...overrides,
    },
  });
}

/**
 * Binds the retrieval endpoint to a session. Pass no session to send
 * unauthenticated requests.
 * @param {import('supertest').Agent} api
 * @param {{ header: string }} [session]
 */
export function auditClient(api, session) {
  const signed = (req) => (session ? req.set('Cookie', session.header) : req);
  return {
    list: (query = {}) => signed(api.get(AUDIT_URL)).query(query),
    // Sent exactly as written, e.g. with repeated parameters.
    raw: (queryString) => signed(api.get(`${AUDIT_URL}?${queryString}`)),
  };
}

// ---------------------------------------------------------------------------
// Simulated persistence failure
// ---------------------------------------------------------------------------

/**
 * Makes inserts into audit_logs raise, without relying on how the application
 * writes them. Pass an action to fail only that event.
 *
 * Test files run one at a time (fileParallelism: false), so the trigger cannot
 * reach another file while a test is running. Should a run be killed before the
 * trigger is dropped, it disarms itself after 60 seconds.
 *
 * @param {string} [action] - a literal from the approved action list
 * @param {{ sqlState?: string }} [options] - SQLSTATE to raise; the default is
 *   what a bare RAISE EXCEPTION uses
 */
export async function breakAuditPersistence(action, { sqlState = 'P0001' } = {}) {
  if (action !== undefined && !/^[A-Z_]+$/.test(action)) {
    throw new Error(`Unsupported action literal: ${action}`);
  }
  if (!/^[0-9A-Z]{5}$/.test(sqlState)) {
    throw new Error(`Unsupported SQLSTATE: ${sqlState}`);
  }
  await repairAuditPersistence();
  // The database clock is used on both sides, so host/container drift is irrelevant.
  const [{ expiry }] = await prisma.$queryRaw`
    SELECT (clock_timestamp() + interval '60 seconds')::text AS expiry`;
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION test_fail_audit_insert() RETURNS trigger AS $$
    BEGIN
      IF clock_timestamp() < '${expiry}'::timestamptz THEN
        RAISE EXCEPTION 'synthetic audit failure' USING ERRCODE = '${sqlState}';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER test_fail_audit_insert
    BEFORE INSERT ON audit_logs
    FOR EACH ROW ${action ? `WHEN (NEW.action = '${action}')` : ''}
    EXECUTE FUNCTION test_fail_audit_insert()`);
}

export async function repairAuditPersistence() {
  await prisma.$executeRawUnsafe('DROP TRIGGER IF EXISTS test_fail_audit_insert ON audit_logs');
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS test_fail_audit_insert()');
}

/** A 500 in the standard envelope that says nothing about what failed. */
export function expectSafeServerError(res) {
  expect(res.status, JSON.stringify(res.body)).toBe(500);
  expect(res.body.success).toBe(false);
  expect(res.body.error.code).toBe('INTERNAL_ERROR');
  expect(res.body.data).toBeUndefined();
  expect(JSON.stringify(res.body)).not.toMatch(
    /synthetic|audit_logs|auditLog|trigger|prisma|P0001|postgres|INSERT |SELECT |"stack"/i,
  );
}

// ---------------------------------------------------------------------------
// Deterministic concurrency
// ---------------------------------------------------------------------------

const LOCKABLE_TABLES = ['audit_logs', 'departments', 'employees', 'refresh_tokens', 'users'];

/**
 * Starts all operations while writes to one table are blocked (reads and row
 * locks still work), so they are all in flight before any of them can commit.
 *
 * @param {string} table
 * @param {Array<() => PromiseLike<any>>} operations
 * @returns {Promise<{ responses: any[], waiters: number }>} `waiters` is how many
 *   backends were queued on a lock at release time; callers assert it to prove
 *   the requests really overlapped.
 */
export function startBehindWriteLock(table, operations) {
  if (!LOCKABLE_TABLES.includes(table)) {
    throw new Error(`Unsupported table: ${table}`);
  }
  return withHeldTransaction(
    (tx) => tx.$executeRawUnsafe(`LOCK TABLE ${table} IN SHARE MODE`),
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
          { timeout: 2000, interval: 10 },
        )
        .catch(() => {});
      await commit();
      return { responses: await Promise.all(pending.map((p) => p.promise)), waiters };
    },
  );
}
