import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, CSRF_HEADER } from '../helpers/auth.js';
import {
  PASSWORD,
  sha256,
  login,
  refresh,
  logout,
  me,
  accessCookie,
  refreshCookie,
} from '../helpers/authApi.js';

/**
 * Captured-log test for the Feature 04 endpoints (spec section 7): no
 * password, token, hash or cookie value may reach the logs.
 *
 * Unlike authLogging.test.js, this keeps the real src/utils/logger.js and only
 * redirects pino's output, so the production redaction settings and request
 * logger are what is under test (including response Set-Cookie headers).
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

describe('auth endpoint logging never leaks secrets', () => {
  const WRONG_PASSWORD = 'Wrong-Synthetic-Pass-9!';
  let api;
  let user;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    user = await createUser();
    hoisted.lines.length = 0;
  });

  /** Waits for one request-completion entry per request, then returns all output. */
  async function capturedLogs(requestCount) {
    await vi.waitFor(() => {
      const completed = hoisted.lines.filter((line) => line.includes('"responseTime"'));
      expect(completed.length).toBeGreaterThanOrEqual(requestCount);
    });
    return hoisted.lines.join('');
  }

  function expectAbsent(logs, secrets) {
    for (const [label, secret] of Object.entries(secrets)) {
      expect(secret, `${label} fixture is missing`).toBeTruthy();
      expect(logs.includes(secret), `${label} was logged`).toBe(false);
    }
  }

  function tokenSecrets(label, res) {
    const access = accessCookie(res).value;
    const refreshRaw = refreshCookie(res).value;
    return {
      [`${label} access token`]: access,
      [`${label} refresh token`]: refreshRaw,
      [`${label} refresh token hash`]: sha256(refreshRaw),
    };
  }

  it('across login, refresh, /me, reuse and logout', async () => {
    const loggedIn = await login(api, user.email);
    expect(loggedIn.status).toBe(200);
    const original = refreshCookie(loggedIn).value;

    const rotated = await refresh(api, original);
    expect(rotated.status).toBe(200);
    expect((await me(api, accessCookie(rotated).value)).status).toBe(200);
    expect((await refresh(api, original)).status).toBe(401);
    expect((await logout(api, refreshCookie(rotated).value)).status).toBe(200);

    const logs = await capturedLogs(5);
    const stored = await prisma.user.findUnique({ where: { id: user.id } });
    expectAbsent(logs, {
      password: PASSWORD,
      'password hash': stored.passwordHash,
      ...tokenSecrets('login', loggedIn),
      ...tokenSecrets('refresh', rotated),
    });
  });

  it('during failed and rejected requests', async () => {
    const unknownToken = 'unknown-synthetic-refresh-token';

    expect((await login(api, user.email, WRONG_PASSWORD)).status).toBe(401);
    expect((await login(api, 'not-an-email', PASSWORD)).status).toBe(400);
    const malformed = await api
      .post('/api/v1/auth/login')
      .set(CSRF_HEADER)
      .set('Content-Type', 'application/json')
      .send(`{"password": "${PASSWORD}",`);
    expect(malformed.status).toBe(400);
    expect((await refresh(api, unknownToken)).status).toBe(401);
    expect((await logout(api, unknownToken)).status).toBe(200);

    const logs = await capturedLogs(5);
    const stored = await prisma.user.findUnique({ where: { id: user.id } });
    expectAbsent(logs, {
      password: PASSWORD,
      'wrong password': WRONG_PASSWORD,
      'password hash': stored.passwordHash,
      'unknown token': unknownToken,
      'unknown token hash': sha256(unknownToken),
    });
  });
});
