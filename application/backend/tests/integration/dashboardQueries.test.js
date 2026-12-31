import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createSession } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import { dashboardClient, seedEmployees, seedJoins, ENDPOINTS } from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/**
 * AC7, FR9 and spec section 8, checked on the SQL that reaches the database. This
 * holds whether the service uses count, groupBy or parameterized raw SQL, inside
 * or outside a transaction. The shared Prisma client is replaced with one that
 * reports its queries.
 */
const log = vi.hoisted(() => ({ queries: [] }));

vi.mock('../../src/config/prisma.js', async () => {
  const { PrismaClient } = await import('@prisma/client');
  const client = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  client.$on('query', (event) => log.queries.push(event.query));
  return { default: client };
});

const AGGREGATE = /\b(count|sum)\s*\(|\bgroup\s+by\b/i;
const MARKER = 'query-log-marker';

let drains = 0;
let api;
let caller;
let client;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  caller = await createSession({ role: 'HR' });
  client = dashboardClient(api, caller);
});

/** Empties the log. Query events can arrive after their result, but they arrive in order. */
async function drainLog() {
  // Unique per call: an earlier marker still in the log would end the wait at once.
  drains += 1;
  const marker = `${MARKER}-${drains}-end`;
  await prisma.$queryRawUnsafe(`SELECT '${marker}' AS marker`);
  await vi.waitFor(() => expect(log.queries.some((sql) => sql.includes(marker))).toBe(true));
}

/** Runs a request and returns every query it sent to the database. */
async function record(send) {
  // Events of the fixtures must be in before the log is cleared.
  await drainLog();
  log.queries.length = 0;
  const res = await send();
  await drainLog();
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return log.queries.filter((sql) => !sql.includes(MARKER));
}

/** The queries of a dashboard request, without those that authentication sends. */
async function dashboardQueries(path, queryString = '') {
  const authentication = await record(() =>
    api.get('/api/v1/auth/me').set('Cookie', caller.header),
  );
  const all = await record(() => client.get(path, queryString));
  return all.filter((sql) => !authentication.includes(sql));
}

const reading = (queries, table) => {
  const pattern = new RegExp(`\\b${table}\\b`);
  return queries.filter((sql) => pattern.test(sql));
};

async function seed(departments, prefix = 'Dept') {
  for (let index = 0; index < departments; index += 1) {
    const department = await createDepartment({ name: `${prefix} ${index}` });
    await seedEmployees(department.id, 1);
    // A different month for each department, so the number of periods grows too.
    await seedJoins(department.id, [`2025-${String((index % 12) + 1).padStart(2, '0')}-10`], {
      status: 'INACTIVE',
    });
  }
}

describe('aggregation happens in the database (AC7)', () => {
  beforeEach(async () => {
    await seed(3);
  });

  it.each([
    ['overview', '', ['employees', 'departments', 'users']],
    ['department-distribution', '', ['employees']],
    ['joining-trends', '', ['employees']],
    ['joining-trends', 'groupBy=year&from=2025-01-01&to=2025-12-31', ['employees']],
  ])('GET /%s?%s never loads plain rows', async (path, queryString, tables) => {
    const queries = await dashboardQueries(path, queryString);

    for (const table of tables) {
      const found = reading(queries, table);
      expect(found.length, `no query read ${table}`).toBeGreaterThan(0);
      expect(found.filter((sql) => !AGGREGATE.test(sql))).toEqual([]);
    }
  });

  it('GET /recent-employees limits the rows in the database', async () => {
    const found = reading(await dashboardQueries('recent-employees'), 'employees');

    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((sql) => !/\blimit\b/i.test(sql))).toEqual([]);
  });

  it.each(ENDPOINTS)('GET /%s never reads password hashes', async (path) => {
    const queries = await dashboardQueries(path);

    expect(queries.length).toBeGreaterThan(0);
    expect(queries.filter((sql) => /password_hash/i.test(sql))).toEqual([]);
  });
});

describe('no N+1 queries', () => {
  it.each([
    ['overview', ''],
    ['department-distribution', ''],
    ['joining-trends', ''],
    ['recent-employees', 'limit=20'],
  ])('GET /%s?%s sends as many queries for more data', async (path, queryString) => {
    await seed(2);
    const few = await dashboardQueries(path, queryString);

    await seed(8, 'More');
    const many = await dashboardQueries(path, queryString);

    expect(few.length).toBeGreaterThan(0);
    expect(many).toHaveLength(few.length);
  });
});
