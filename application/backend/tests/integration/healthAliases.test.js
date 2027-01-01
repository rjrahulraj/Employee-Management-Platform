import { describe, it, expect, vi, afterEach } from 'vitest';
import { api } from '../helpers/app.js';
import prisma from '../../src/config/prisma.js';
import { expectError, withoutRequestId } from '../helpers/authApi.js';

/**
 * Root health aliases (Feature 11): /health/live and /health/ready behave like
 * the existing /api/v1/health endpoints, which health.test.js and
 * healthReady.test.js cover.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

const failDatabase = () =>
  vi
    .spyOn(prisma, '$queryRaw')
    .mockRejectedValue(new Error('Host emp-db.internal:5432 rejected password for app_user'));

describe('GET /health/live', () => {
  it('returns the same body shape as /api/v1/health, without authentication', async () => {
    const res = await api.get('/health/live');
    const existing = await api.get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: existing.body.message,
      data: { status: 'ok', uptime: expect.any(Number), timestamp: expect.any(String) },
    });
    expect(Number.isNaN(Date.parse(res.body.data.timestamp))).toBe(false);
  });

  it('does not depend on the database', async () => {
    const query = failDatabase();

    const res = await api.get('/health/live');

    expect(res.status).toBe(200);
    expect(query).not.toHaveBeenCalled();
  });

  it('carries the request id and security headers', async () => {
    const res = await api.get('/health/live').set('X-Request-Id', 'health-alias-request-1');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('health-alias-request-1');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });
});

describe('GET /health/ready', () => {
  it('returns the same body as /api/v1/health/ready, without authentication', async () => {
    const res = await api.get('/health/ready');
    const existing = await api.get('/api/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(existing.body);
    expect(res.body.data).toEqual({ status: 'ready' });
  });

  it('answers 503 like the existing path when the database rejects, leaking nothing', async () => {
    failDatabase();

    const res = await api.get('/health/ready');
    const existing = await api.get('/api/v1/health/ready');

    expectError(res, 503, 'SERVICE_UNAVAILABLE');
    expect(withoutRequestId(res.body)).toEqual(withoutRequestId(existing.body));
    expect(JSON.stringify(res.body)).not.toMatch(/emp-db|5432|app_user|password|stack/i);
  });

  // Real timers: the 2-second readiness timeout is allowed to fire.
  it('answers 503 when the database does not respond', async () => {
    vi.spyOn(prisma, '$queryRaw').mockImplementation(() => new Promise(() => {}));

    const res = await api.get('/health/ready');

    expectError(res, 503, 'SERVICE_UNAVAILABLE');
  }, 10000);
});
