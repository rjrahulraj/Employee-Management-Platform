import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { CSRF_HEADER } from '../helpers/auth.js';
import {
  USERS_URL,
  usersClient,
  createSession,
  createAdminSession,
  newUserBody,
} from '../helpers/usersApi.js';

/**
 * No password or password hash may reach the logs (AC4, AC8), and neither may
 * the value of the list endpoint's "search" parameter, which holds email
 * addresses (no unnecessary PII in logs). Keeps the real logger and only
 * redirects pino's output, as authEndpointsLogging.test.js does.
 */
const hoisted = vi.hoisted(() => ({ lines: [] }));

vi.mock('pino', async () => {
  const actual = await vi.importActual('pino');
  const { Writable } = await import('stream');
  const stream = new Writable({
    write(chunk, _enc, done) {
      hoisted.lines.push(chunk.toString());
      done();
    },
  });
  return {
    ...actual,
    // Tests run with LOG_LEVEL=silent; force everything to be captured.
    default: (options) => actual.default({ ...options, level: 'trace' }, stream),
  };
});

const { createApp } = await import('../../src/app.js');

describe('user management logging never leaks passwords', () => {
  let api;
  let admin;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = usersClient(api, admin);
    hoisted.lines.length = 0;
  });

  it('across successful and rejected requests', async () => {
    const accepted = newUserBody({ password: 'Accepted-Synthetic-Pass-1!' });
    const weak = 'weak-synthetic-pw';
    const duplicate = 'Duplicate-Synthetic-Pass-2!';
    const unreadable = 'Unreadable-Synthetic-Pass-3!';

    const created = await client.create(accepted);
    expect(created.status).toBe(201);
    const { id } = created.body.data;
    expect((await client.create(newUserBody({ password: weak }))).status).toBe(400);
    const conflict = newUserBody({ email: accepted.email, password: duplicate });
    expect((await client.create(conflict)).status).toBe(409);
    const malformed = await api
      .post(USERS_URL)
      .set(CSRF_HEADER)
      .set('Cookie', admin.header)
      .set('Content-Type', 'application/json')
      .send(`{"password": "${unreadable}",`);
    expect(malformed.status).toBe(400);
    expect((await client.list()).status).toBe(200);
    expect((await client.get(id)).status).toBe(200);
    expect((await client.update(id, { name: 'Logged Change' })).status).toBe(200);
    expect((await client.setStatus(id, { isActive: false })).status).toBe(200);

    await vi.waitFor(() => {
      const completed = hoisted.lines.filter((line) => line.includes('"responseTime"'));
      expect(completed.length).toBeGreaterThanOrEqual(8);
    });
    const logs = hoisted.lines.join('');
    const stored = await prisma.user.findUnique({ where: { id } });

    const secrets = {
      'accepted password': accepted.password,
      'rejected password': weak,
      'duplicate password': duplicate,
      'unparsed password': unreadable,
      'password hash': stored.passwordHash,
    };
    for (const [label, secret] of Object.entries(secrets)) {
      expect(logs.includes(secret), `${label} was logged`).toBe(false);
    }
  });
});

/**
 * Each row: label, raw query string, caller, expected status, the values that
 * must not be logged, and the other parameters that must stay visible. The
 * "needle" markers read the same in every encoding, so a partly redacted or
 * re-encoded value is caught too.
 */
const SEARCH_REQUESTS = [
  [
    'a percent-encoded address',
    'search=needle-enc%40needle-domain.example',
    'ADMIN',
    200,
    ['needle-enc%40needle-domain.example', 'needle-enc', 'needle-domain'],
    [],
  ],
  [
    'an unencoded address',
    'search=needle-raw@needle-domain.example',
    'ADMIN',
    200,
    ['needle-raw@needle-domain.example', 'needle-raw', 'needle-domain'],
    [],
  ],
  [
    'a value containing an encoded "&" and "="',
    'search=needle-head%26needle-mid%3Dneedle-tail&limit=5',
    'ADMIN',
    200,
    ['needle-head', 'needle-mid', 'needle-tail'],
    ['limit=5'],
  ],
  [
    'a value between page and limit',
    'page=2&search=needle-between%40needle-domain.example&limit=5',
    'ADMIN',
    200,
    ['needle-between', 'needle-domain'],
    ['page=2', 'limit=5'],
  ],
  [
    'a repeated parameter (400)',
    'search=needle-first%40needle-domain.example&page=3&search=needle-second@needle-domain.example',
    'ADMIN',
    400,
    ['needle-first', 'needle-second', 'needle-domain'],
    ['page=3'],
  ],
  [
    'a request with an invalid limit (400)',
    'search=needle-invalid%40needle-domain.example&limit=101',
    'ADMIN',
    400,
    ['needle-invalid', 'needle-domain'],
    ['limit=101'],
  ],
  [
    'an unauthenticated request (401)',
    'search=needle-anon%40needle-domain.example&page=4',
    null,
    401,
    ['needle-anon', 'needle-domain'],
    ['page=4'],
  ],
  [
    'a forbidden request (403)',
    'search=needle-hr%40needle-domain.example&page=6',
    'HR',
    403,
    ['needle-hr', 'needle-domain'],
    ['page=6'],
  ],
];

describe('user management logging never records search values', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
  });

  it.each(SEARCH_REQUESTS)('for %s', async (_label, query, role, status, values, visible) => {
    const req = api.get(`${USERS_URL}?${query}`);
    if (role) {
      req.set('Cookie', (await createSession({ role })).header);
    }
    hoisted.lines.length = 0;

    const res = await req;

    expect(res.status, JSON.stringify(res.body)).toBe(status);
    const completed = await vi.waitFor(() => {
      const line = hoisted.lines.find((entry) => entry.includes('"responseTime"'));
      expect(line).toBeDefined();
      return JSON.parse(line);
    });
    const logs = hoisted.lines.join('').toLowerCase();
    for (const value of values) {
      expect(logs.includes(value.toLowerCase()), `"${value}" was logged`).toBe(false);
    }
    // The request is still traceable: path and other parameters are kept.
    expect(completed.req.url).toContain(USERS_URL);
    for (const parameter of visible) {
      expect(completed.req.url).toContain(parameter);
    }
  });
});
