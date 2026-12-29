import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser, sessionCookies, createTestApp } from '../helpers/auth.js';

/**
 * Integration tests for src/middleware/authorizeRoles.js mounted after
 * authenticate in a real HTTP route (AC15).
 */
describe('authorizeRoles integration', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('allows a user whose role is in the permitted list', async () => {
    const app = createTestApp({ withAuth: true, roles: ['ADMIN', 'HR'] });
    const api = request(app);
    const user = await createUser({ role: 'HR' });
    const { header } = await sessionCookies(user);

    const res = await api.get('/api/v1/whoami').set('Cookie', header);

    expect(res.status).toBe(200);
  });

  it('returns 403 FORBIDDEN for an authenticated user whose role is not permitted', async () => {
    const app = createTestApp({ withAuth: true, roles: ['ADMIN'] });
    const api = request(app);
    const user = await createUser({ role: 'HR' });
    const { header } = await sessionCookies(user);

    const res = await api.get('/api/v1/whoami').set('Cookie', header);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 401 when there is no authenticated user at all', async () => {
    const app = createTestApp({ withAuth: true, roles: ['ADMIN'] });
    const api = request(app);

    const res = await api.get('/api/v1/whoami');

    expect(res.status).toBe(401);
  });

  it('403 response body contains no details about the required roles', async () => {
    const app = createTestApp({ withAuth: true, roles: ['ADMIN'] });
    const api = request(app);
    const user = await createUser({ role: 'HR' });
    const { header } = await sessionCookies(user);

    const res = await api.get('/api/v1/whoami').set('Cookie', header);

    expect(res.body.error.details).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/ADMIN/);
  });

  it('403 response includes a requestId', async () => {
    const app = createTestApp({ withAuth: true, roles: ['ADMIN'] });
    const api = request(app);
    const user = await createUser({ role: 'HR' });
    const { header } = await sessionCookies(user);

    const res = await api.get('/api/v1/whoami').set('Cookie', header);

    expect(res.body.error.requestId).toBeDefined();
  });
});
