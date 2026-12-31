import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { dashboardClient, ENDPOINTS } from '../helpers/dashboardApi.js';

/**
 * AC6: only ADMIN and HR. The database has no third role, so authentication is
 * replaced with a stub that reports one. This proves that the dashboard routes
 * apply a role check of their own, ahead of validation, and fail closed.
 */
const hoisted = vi.hoisted(() => ({ role: 'HR' }));

vi.mock('../../src/middleware/authenticate.js', () => ({
  authenticate: (req, _res, next) => {
    req.user = { id: '11111111-1111-4111-8111-111111111111', role: hoisted.role };
    next();
  },
}));

const { createApp } = await import('../../src/app.js');

describe('dashboard role check', () => {
  let client;

  beforeEach(async () => {
    await resetDb();
    client = dashboardClient(request(createApp()));
    hoisted.role = 'HR';
  });

  it.each([
    ...ENDPOINTS.map((path) => [path, '']),
    ['joining-trends', 'groupBy=week&from=x'],
    ['recent-employees', 'limit=abc'],
  ])('GET /dashboard/%s?%s is 403 for any other role', async (path, queryString) => {
    // Positive control: the route exists and an allowed role reaches it.
    expect((await client.get(path)).status).toBe(200);
    hoisted.role = 'OTHER';

    const res = await client.get(path, queryString);

    expectError(res, 403, 'FORBIDDEN');
    expect(res.body.data).toBeUndefined();
    expect(res.body.error.details).toBeUndefined();
  });
});
