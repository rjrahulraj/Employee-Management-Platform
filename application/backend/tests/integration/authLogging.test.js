import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';

/**
 * Captured-log tests for AC18: no raw token, token hash, or cookie value is
 * ever logged, including during failed authentication and refresh-token
 * rotation. Mocks src/utils/logger.js with an in-memory capture logger built
 * from the same redact configuration as production (see logCapture.js).
 */
// vi.hoisted gives the mock factory below a place to stash the logs array
// so test bodies (which run after all mocks are set up) can read it.
const hoisted = vi.hoisted(() => ({ logs: [] }));

vi.mock('../../src/utils/logger.js', async () => {
  const { createTestLogger: build } = await import('../helpers/logCapture.js');
  const { logger, logs } = build();
  hoisted.logs = logs;
  return { default: logger };
});

const { createUser, sessionCookies, accessCookieHeader, createTestApp } = await import(
  '../helpers/auth.js'
);
const { issueRefreshToken, rotateRefreshToken } = await import(
  '../../src/services/refreshToken.service.js'
);

describe('auth logging never leaks secrets (AC18)', () => {
  let api;

  beforeEach(async () => {
    await resetDb();
    hoisted.logs.length = 0;
    const app = createTestApp({ withAuth: true });
    api = request(app);
  });

  it('a successful authentication does not log the raw access token', async () => {
    const user = await createUser();
    const { header, accessToken } = await sessionCookies(user);

    await api.get('/api/v1/whoami').set('Cookie', header);

    const serialized = JSON.stringify(hoisted.logs);
    expect(serialized).not.toContain(accessToken);
  });

  it('a failed authentication (tampered token) does not log the raw token value', async () => {
    const user = await createUser();
    const { accessToken } = await sessionCookies(user);
    const tampered = accessToken.slice(0, -2) + 'zz';

    await api.get('/api/v1/whoami').set('Cookie', accessCookieHeader(tampered));

    const serialized = JSON.stringify(hoisted.logs);
    expect(serialized).not.toContain(tampered);
  });

  it('a failed authentication does not log the Cookie header value', async () => {
    const user = await createUser();
    const { header } = await sessionCookies(user);

    await api.get('/api/v1/whoami').set('Cookie', header + 'corrupted');

    for (const entry of hoisted.logs) {
      if (entry.req?.headers?.cookie) {
        expect(entry.req.headers.cookie).toBe('[REDACTED]');
      }
    }
  });

  it('issuing a refresh token does not log the raw refresh token', async () => {
    const user = await createUser();
    const { rawToken } = await issueRefreshToken(user.id);

    const serialized = JSON.stringify(hoisted.logs);
    expect(serialized).not.toContain(rawToken);
  });

  it('rotating a refresh token does not log either the old or new raw token', async () => {
    const user = await createUser();
    const { rawToken: original } = await issueRefreshToken(user.id);
    const { rawToken: successor } = await rotateRefreshToken(original);

    const serialized = JSON.stringify(hoisted.logs);
    expect(serialized).not.toContain(original);
    expect(serialized).not.toContain(successor);
  });

  it('a rejected (reused) refresh-token rotation does not log the raw token', async () => {
    const user = await createUser();
    const { rawToken: original } = await issueRefreshToken(user.id);
    await rotateRefreshToken(original);

    await rotateRefreshToken(original).catch(() => {});

    const serialized = JSON.stringify(hoisted.logs);
    expect(serialized).not.toContain(original);
  });
});
