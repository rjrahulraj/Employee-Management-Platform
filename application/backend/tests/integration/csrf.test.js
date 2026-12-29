import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

/**
 * Integration tests for src/middleware/csrfProtection.js (AC16), exercised
 * through real HTTP requests against a test-only app (tests/helpers/auth.js
 * createTestApp) mounted under /api/v1, mirroring where the real app mounts
 * csrfProtection (src/routes/index.js) without modifying production routing.
 *
 * CORS_ORIGINS is mocked to a known value so the "listed origin" case is
 * deterministic.
 */
vi.mock('../../src/config/index.js', async () => {
  const actual = await vi.importActual('../../src/config/index.js');
  return {
    default: Object.freeze({
      ...actual.default,
      CORS_ORIGINS: ['https://allowed-frontend.example.com'],
    }),
  };
});

const { createTestApp } = await import('../helpers/auth.js');

describe('csrfProtection integration (AC16)', () => {
  let api;

  beforeEach(() => {
    const app = createTestApp({ withCsrf: true });
    api = request(app);
  });

  it('GET passes without the custom header', async () => {
    const res = await api.get('/api/v1/whoami');
    expect(res.status).not.toBe(403);
  });

  it('HEAD passes without the custom header', async () => {
    const res = await api.head('/api/v1/whoami');
    expect(res.status).not.toBe(403);
  });

  it('OPTIONS passes without the custom header', async () => {
    const res = await api.options('/api/v1/echo');
    expect(res.status).not.toBe(403);
  });

  it('POST without X-Requested-With is rejected with 403 FORBIDDEN', async () => {
    const res = await api.post('/api/v1/echo').send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('PUT without X-Requested-With is rejected with 403', async () => {
    const res = await api.put('/api/v1/echo').send({});
    expect(res.status).toBe(403);
  });

  it('PATCH without X-Requested-With is rejected with 403', async () => {
    const res = await api.patch('/api/v1/echo').send({});
    expect(res.status).toBe(403);
  });

  it('DELETE without X-Requested-With is rejected with 403', async () => {
    const res = await api.delete('/api/v1/echo');
    expect(res.status).toBe(403);
  });

  it('POST with the header and no Origin header passes', async () => {
    const res = await api.post('/api/v1/echo').set('X-Requested-With', 'XMLHttpRequest').send({});
    expect(res.status).toBe(201);
  });

  it('POST with the header and a foreign Origin is rejected with 403', async () => {
    const res = await api
      .post('/api/v1/echo')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Origin', 'https://attacker.example.com')
      .send({});
    expect(res.status).toBe(403);
  });

  it('POST with the header and an Origin listed in CORS_ORIGINS passes', async () => {
    const res = await api
      .post('/api/v1/echo')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Origin', 'https://allowed-frontend.example.com')
      .send({});
    expect(res.status).toBe(201);
  });

  it('403 responses use the standard error envelope with a requestId and no leaked details', async () => {
    const res = await api.post('/api/v1/echo').send({});
    expect(res.body.success).toBe(false);
    expect(res.body.error.requestId).toBeDefined();
    expect(res.body.error.details).toBeUndefined();
  });
});
