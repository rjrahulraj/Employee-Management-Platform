import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createAdminSession } from '../helpers/usersApi.js';
import { departmentsClient } from '../helpers/departmentsApi.js';
import { snapshotDatabase } from '../helpers/dashboardApi.js';
import { AUDIT_FIELDS, AUDIT_MESSAGE, auditClient, seedAuditLog } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/audit-logs: AC5. */

let api;
let admin;
let logs;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  logs = auditClient(api, admin);
});

function ok(res) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res;
}

const ids = (res) => res.body.data.map((item) => item.id);
const uuid = (number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const at = (iso) => new Date(iso);

/** `count` rows, one second apart; returns their ids, newest first. */
async function seedSeries(count) {
  const rows = Array.from({ length: count }, (_value, index) => ({
    id: uuid(index + 1),
    action: 'LOGIN_FAILED',
    entityType: 'USER',
    outcome: 'FAILURE',
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
  }));
  await prisma.auditLog.createMany({ data: rows });
  return rows.map((row) => row.id).reverse();
}

it('AL-140 returns the approved envelope and item fields (AC5)', async () => {
  const entityId = uuid(900);
  await seedAuditLog({
    id: uuid(1),
    userId: admin.user.id,
    action: 'USER_ROLE_UPDATED',
    entityType: 'USER',
    entityId,
    outcome: 'SUCCESS',
    metadata: { role: { from: 'HR', to: 'ADMIN' } },
    createdAt: at('2026-03-10T08:30:00.123Z'),
  });

  const res = ok(await logs.list());

  expect(res.body).toEqual({
    success: true,
    message: AUDIT_MESSAGE,
    data: [
      {
        id: uuid(1),
        actorId: admin.user.id,
        action: 'USER_ROLE_UPDATED',
        entityType: 'USER',
        entityId,
        outcome: 'SUCCESS',
        metadata: { role: { from: 'HR', to: 'ADMIN' } },
        createdAt: '2026-03-10T08:30:00.123Z',
      },
    ],
    meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
  });
});

it('AL-141 returns null fields as null and never expands the actor (AC3, AC5)', async () => {
  await seedAuditLog();

  const [item] = ok(await logs.list()).body.data;

  expect(Object.keys(item).sort()).toEqual(AUDIT_FIELDS);
  expect(item).toMatchObject({
    actorId: null,
    entityId: null,
    metadata: null,
    outcome: 'FAILURE',
  });
});

it('AL-142 returns an empty page when there are no records (AC5)', async () => {
  const res = ok(await logs.list());

  expect(res.body.data).toEqual([]);
  expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0 });
});

it('AL-143 orders by createdAt descending, then id ascending (AC5)', async () => {
  const shared = at('2026-03-10T10:00:00.000Z');
  // Inserted in an order that matches neither sort key.
  await seedAuditLog({ id: uuid(3), createdAt: shared });
  await seedAuditLog({ id: uuid(5), createdAt: at('2026-03-09T10:00:00.000Z') });
  await seedAuditLog({ id: uuid(1), createdAt: shared });
  await seedAuditLog({ id: uuid(4), createdAt: at('2026-03-11T10:00:00.000Z') });
  await seedAuditLog({ id: uuid(2), createdAt: shared });

  expect(ids(ok(await logs.list()))).toEqual([4, 1, 2, 3, 5].map(uuid));
});

it.each([
  ['the default page', {}, 1, 10, [0, 10]],
  ['page 2', { page: 2 }, 2, 10, [10, 20]],
  ['the last, partial page', { page: 3 }, 3, 10, [20, 25]],
  ['a page past the end', { page: 4 }, 4, 10, [25, 25]],
  ['a custom limit', { page: 2, limit: 7 }, 2, 7, [7, 14]],
])('AL-144 paginates: %s (AC5)', async (_label, query, page, limit, [start, end]) => {
  const newestFirst = await seedSeries(25);

  const res = ok(await logs.list(query));

  expect(ids(res)).toEqual(newestFirst.slice(start, end));
  expect(res.body.meta).toEqual({ page, limit, total: 25, totalPages: Math.ceil(25 / limit) });
});

it('AL-145 never repeats or skips records that share a timestamp (AC5)', async () => {
  const createdAt = at('2026-03-10T10:00:00.000Z');
  await prisma.auditLog.createMany({
    data: Array.from({ length: 23 }, (_value, index) => ({
      id: uuid(index + 1),
      action: 'LOGOUT',
      entityType: 'USER',
      createdAt,
    })),
  });

  const seen = [];
  for (let page = 1; page <= 5; page += 1) {
    seen.push(...ids(ok(await logs.list({ page, limit: 5 }))));
  }

  expect(seen).toEqual(Array.from({ length: 23 }, (_value, index) => uuid(index + 1)));
});

it('AL-146 caps a page of a large data set at 100 (AC5)', async () => {
  const newestFirst = await seedSeries(150);

  const first = ok(await logs.list({ limit: 100 }));
  const second = ok(await logs.list({ limit: 100, page: 2 }));

  expect(ids(first)).toEqual(newestFirst.slice(0, 100));
  expect(ids(second)).toEqual(newestFirst.slice(100));
  expect(first.body.meta).toEqual({ page: 1, limit: 100, total: 150, totalPages: 2 });
});

describe('filters', () => {
  const ENTITY_A = uuid(901);
  const ENTITY_B = uuid(902);
  let second;

  beforeEach(async () => {
    second = await createAdminSession();
    const rows = [
      [1, admin.user.id, 'USER_UPDATED', 'USER', ENTITY_A, 'SUCCESS'],
      [2, admin.user.id, 'DEPARTMENT_UPDATED', 'DEPARTMENT', ENTITY_B, 'SUCCESS'],
      [3, second.user.id, 'USER_UPDATED', 'USER', ENTITY_B, 'SUCCESS'],
      [4, null, 'LOGIN_FAILED', 'USER', null, 'FAILURE'],
      [5, null, 'REFRESH_TOKEN_REUSE', 'USER', ENTITY_A, 'FAILURE'],
    ];
    for (const [number, userId, action, entityType, entityId, outcome] of rows) {
      await seedAuditLog({
        id: uuid(number),
        userId,
        action,
        entityType,
        entityId,
        outcome,
        createdAt: at(`2026-03-10T10:00:0${number}.000Z`),
      });
    }
  });

  /** Asserts the matching rows, newest first, and that the total follows the filter. */
  async function expectMatches(query, numbers) {
    const res = ok(await logs.list(query));
    expect(ids(res)).toEqual(numbers.map(uuid));
    expect(res.body.meta.total).toBe(numbers.length);
    expect(res.body.meta.totalPages).toBe(numbers.length === 0 ? 0 : 1);
  }

  it.each([
    ['actorId', () => ({ actorId: admin.user.id }), [2, 1]],
    ['another actorId', () => ({ actorId: second.user.id }), [3]],
    ['action', () => ({ action: 'USER_UPDATED' }), [3, 1]],
    ['entityType', () => ({ entityType: 'DEPARTMENT' }), [2]],
    ['entityId', () => ({ entityId: ENTITY_A }), [5, 1]],
    ['outcome FAILURE', () => ({ outcome: 'FAILURE' }), [5, 4]],
    ['outcome SUCCESS', () => ({ outcome: 'SUCCESS' }), [3, 2, 1]],
  ])('AL-147 filters by %s (AC5)', async (_label, query, numbers) => {
    await expectMatches(query(), numbers);
  });

  it.each([
    ['actor and action', () => ({ actorId: admin.user.id, action: 'USER_UPDATED' }), [1]],
    ['entity type and id', () => ({ entityType: 'USER', entityId: ENTITY_B }), [3]],
    ['outcome and entity id', () => ({ outcome: 'FAILURE', entityId: ENTITY_A }), [5]],
    ['filters that exclude each other', () => ({ action: 'LOGIN_FAILED', outcome: 'SUCCESS' }), []],
    ['an unknown actor', () => ({ actorId: uuid(999) }), []],
  ])('AL-148 combines filters: %s (AC5)', async (_label, query, numbers) => {
    await expectMatches(query(), numbers);
  });

  it('AL-149 applies pagination to the filtered result (AC5)', async () => {
    const res = ok(await logs.list({ entityType: 'USER', limit: 3, page: 2 }));

    expect(ids(res)).toEqual([uuid(1)]);
    expect(res.body.meta).toEqual({ page: 2, limit: 3, total: 4, totalPages: 2 });
  });
});

describe('date range', () => {
  const INSTANTS = [
    '2026-03-09T23:59:59.999Z',
    '2026-03-10T00:00:00.000Z',
    '2026-03-11T12:00:00.000Z',
    '2026-03-12T23:59:59.999Z',
    '2026-03-13T00:00:00.000Z',
  ];

  beforeEach(async () => {
    for (const [index, instant] of INSTANTS.entries()) {
      await seedAuditLog({ id: uuid(index + 1), createdAt: at(instant) });
    }
  });

  it.each([
    ['from only', { from: '2026-03-10' }, [5, 4, 3, 2]],
    ['to only', { to: '2026-03-12' }, [4, 3, 2, 1]],
    ['both bounds', { from: '2026-03-10', to: '2026-03-12' }, [4, 3, 2]],
    ['a single day', { from: '2026-03-10', to: '2026-03-10' }, [2]],
    ['a single day, at its end', { from: '2026-03-12', to: '2026-03-12' }, [4]],
    ['a range with no records', { from: '2025-01-01', to: '2025-12-31' }, []],
  ])('AL-150 includes whole UTC days: %s (AC5)', async (_label, query, numbers) => {
    const res = ok(await logs.list(query));

    expect(ids(res)).toEqual(numbers.map(uuid));
    expect(res.body.meta.total).toBe(numbers.length);
  });
});

describe('validation', () => {
  function expectInvalid(res, parameter) {
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.data).toBeUndefined();
    expect(res.body.error.details.map((detail) => detail.field)).toContain(`query.${parameter}`);
    expect(JSON.stringify(res.body)).not.toMatch(/prisma|SELECT |"stack"/i);
  }

  it.each([
    ['page', '0'],
    ['page', '-1'],
    ['page', '1.5'],
    ['page', 'abc'],
    ['page', ''],
    ['limit', '0'],
    ['limit', '-5'],
    ['limit', '101'],
    ['limit', 'all'],
    ['limit', ''],
    ['actorId', 'not-a-uuid'],
    ['actorId', ''],
    ['entityId', 'not-a-uuid'],
    ['entityId', '123'],
    ['outcome', 'MAYBE'],
    ['outcome', ''],
    ['from', '2026-02-30'],
    ['from', '2026-13-01'],
    ['from', '10-03-2026'],
    ['from', '2026-03-10T00:00:00Z'],
    ['from', 'yesterday'],
    ['from', ''],
    ['from', '0000-01-01'],
    ['to', '2026-02-30'],
    ['to', 'tomorrow'],
    ['to', ''],
  ])('AL-151 rejects %s=%j (AC5)', async (parameter, value) => {
    expectInvalid(await logs.list({ [parameter]: value }), parameter);
  });

  it('AL-152 rejects from later than to (AC5)', async () => {
    expectInvalid(await logs.list({ from: '2026-03-11', to: '2026-03-10' }), 'from');
  });

  it.each([
    ['page', 'page=1&page=2'],
    ['limit', 'limit=5&limit=6'],
    ['action', 'action=LOGOUT&action=LOGIN_FAILED'],
    ['outcome', 'outcome=SUCCESS&outcome=FAILURE'],
    ['from', 'from=2026-03-10&from=2026-03-11'],
  ])('AL-153 rejects a repeated %s (AC5)', async (parameter, queryString) => {
    expectInvalid(await logs.raw(queryString), parameter);
  });

  it('AL-154 ignores unknown parameters (AC5)', async () => {
    await seedAuditLog({ id: uuid(1), createdAt: at('2026-03-10T10:00:00.000Z') });
    await seedAuditLog({ id: uuid(2), createdAt: at('2026-03-11T10:00:00.000Z') });

    const res = ok(
      await logs.raw(`sortBy=id&sortOrder=asc&userId=${uuid(999)}&select=passwordHash&nope=1`),
    );

    expect(ids(res)).toEqual([uuid(2), uuid(1)]);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(AUDIT_FIELDS);
  });
});

it('AL-155 returns events produced by real requests (AC1, AC5)', async () => {
  const created = await departmentsClient(api, admin).create({ name: 'Logistics' });
  expect(created.status).toBe(201);

  const res = ok(
    await logs.list({
      actorId: admin.user.id,
      action: 'DEPARTMENT_CREATED',
      entityType: 'DEPARTMENT',
      entityId: created.body.data.id,
      outcome: 'SUCCESS',
    }),
  );

  expect(res.body.meta.total).toBe(1);
  expect(res.body.data[0]).toMatchObject({ actorId: admin.user.id, metadata: null });
});

it('AL-156 changes nothing and records nothing when logs are read (AC1, AC7)', async () => {
  await seedAuditLog();
  const before = await snapshotDatabase();

  ok(await logs.list());
  ok(await logs.list({ outcome: 'FAILURE' }));
  expect((await logs.list({ limit: 101 })).status).toBe(400);

  expect(await snapshotDatabase()).toEqual(before);
});
