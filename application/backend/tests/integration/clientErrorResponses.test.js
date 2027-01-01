import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetDb } from '../helpers/db.js';
import { createUser, sessionCookies, accessCookieHeader, CSRF_HEADER } from '../helpers/auth.js';
import {
  createFreshApi,
  restoreFreshApps,
  expectError,
  withoutRequestId,
} from '../helpers/authApi.js';

/**
 * Regression tests for client mistakes that reach the central error handler
 * without being an AppError (Feature 11): refused request headers on a static
 * documentation file and badly percent-encoded path parameters. Both must be
 * 4xx answers that leave no error-level log.
 *
 * As in authEndpointsLogging.test.js, the real logger is kept and only pino's
 * output is redirected.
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

const PINO_ERROR_LEVEL = 50;

/** Waits for the request-completion entry, so that an empty log cannot pass. */
async function expectNoErrorLog() {
  await vi.waitFor(() => {
    expect(hoisted.lines.some((line) => line.includes('"responseTime"'))).toBe(true);
  });
  const errors = hoisted.lines
    .map((line) => JSON.parse(line))
    .filter((entry) => entry.level >= PINO_ERROR_LEVEL);
  expect(errors.map((entry) => entry.msg)).toEqual([]);
}

function expectClientError(res, status) {
  expectError(res, status, 'VALIDATION_ERROR');
  expect(res.headers['content-type']).toContain('application/json');
  expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
}

describe.each(['development', 'test', 'production'])('client errors (NODE_ENV=%s)', (nodeEnv) => {
  let api;

  beforeEach(async () => {
    await resetDb();
    // A developer's .env file must not refill the variables left unset here.
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
    api = await createFreshApi({
      NODE_ENV: nodeEnv,
      API_DOCS_ENABLED: 'true',
      COOKIE_SECURE: undefined,
      TRUST_PROXY: undefined,
      CORS_ORIGINS: undefined,
    });
    hoisted.lines.length = 0;
  });

  afterEach(async () => {
    vi.doUnmock('dotenv');
    await restoreFreshApps();
  });

  describe.each(['swagger-ui-bundle.js', 'swagger-ui.css', 'favicon-32x32.png'])(
    'refused request headers on /api/docs/%s',
    (file) => {
      it.each([
        ['Range', 'bytes=999999999-', 416],
        ['If-Match', '"nope"', 412],
      ])('answers %s: %s with %i and the error envelope', async (header, value, status) => {
        const res = await api.get(`/api/docs/${file}`).set(header, value);

        expect(res.status).toBe(status);
        expectClientError(res, status);
        await expectNoErrorLog();
      });
    },
  );

  describe('badly percent-encoded path parameters', () => {
    it.each([
      ['get', '/api/v1/users/%ZZ', ['ZZ']],
      ['get', '/api/v1/departments/%E0%A4%A', ['%E0', '%A4']],
      ['get', '/api/v1/employees/synthetic-needle%ZZ', ['synthetic-needle', 'ZZ']],
      ['patch', '/api/v1/users/%ZZ/status', ['ZZ']],
    ])('answers %s %s with 400 without echoing it', async (method, url, fragments) => {
      const admin = await createUser({ role: 'ADMIN' });
      const { accessToken } = await sessionCookies(admin);
      hoisted.lines.length = 0;

      const res = await api[method](url)
        .set(CSRF_HEADER)
        .set('Cookie', accessCookieHeader(accessToken));

      expectClientError(res, 400);
      const body = JSON.stringify(withoutRequestId(res.body));
      for (const fragment of fragments) {
        expect(body).not.toContain(fragment);
      }
      await expectNoErrorLog();
    });
  });
});
