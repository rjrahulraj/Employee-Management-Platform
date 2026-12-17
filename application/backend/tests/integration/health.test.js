import { describe, it, expect } from 'vitest';
import { api } from '../helpers/app.js';

/**
 * Integration tests for GET /api/v1/health (AC1, AC2).
 * Uses Supertest via the shared app helper (no port binding required).
 */
describe('GET /api/v1/health', () => {
  it('returns HTTP 200', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.status).toBe(200);
  });

  it('returns success:true', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.body.success).toBe(true);
  });

  it('returns message "Service is healthy"', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.body.message).toBe('Service is healthy');
  });

  it('returns data.status of "ok"', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.body.data.status).toBe('ok');
  });

  it('returns data.uptime as a number', async () => {
    const res = await api.get('/api/v1/health');

    expect(typeof res.body.data.uptime).toBe('number');
  });

  it('returns data.timestamp as a valid ISO-8601 string', async () => {
    const res = await api.get('/api/v1/health');
    const timestamp = res.body.data.timestamp;

    expect(typeof timestamp).toBe('string');
    // Verify it is a valid ISO date
    expect(isNaN(Date.parse(timestamp))).toBe(false);
    expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('includes X-Request-Id response header', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.headers['x-request-id']).toBeDefined();
    expect(res.headers['x-request-id'].length).toBeGreaterThan(0);
  });

  it('requires no authentication', async () => {
    // No auth header sent; expect 200 not 401
    const res = await api.get('/api/v1/health');

    expect(res.status).toBe(200);
  });

  it('does not expose version information in the response body', async () => {
    const res = await api.get('/api/v1/health');
    const bodyStr = JSON.stringify(res.body);

    expect(bodyStr).not.toContain('"version"');
  });

  it('does not expose environment or config in the response body', async () => {
    const res = await api.get('/api/v1/health');
    const bodyStr = JSON.stringify(res.body);

    expect(bodyStr).not.toContain('"env"');
    expect(bodyStr).not.toContain('"NODE_ENV"');
    expect(bodyStr).not.toContain('"PORT"');
  });

  it('echoes a valid inbound X-Request-Id header', async () => {
    const inboundId = 'my-custom-req-id-1234';
    const res = await api.get('/api/v1/health').set('X-Request-Id', inboundId);

    expect(res.headers['x-request-id']).toBe(inboundId);
  });
});
