import { describe, it, expect } from 'vitest';
import { api } from '../helpers/app.js';

/**
 * Integration tests for the 404 handler (AC3).
 * Verifies that unknown routes return the standard error response.
 */
describe('404 Not Found handler', () => {
  it('returns 404 for an unknown GET route', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
  });

  it('returns success:false for an unknown route', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.body.success).toBe(false);
  });

  it('returns error.code of NOT_FOUND', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns a non-empty message', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(typeof res.body.message).toBe('string');
    expect(res.body.message.length).toBeGreaterThan(0);
  });

  it('includes X-Request-Id in the response header', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('includes requestId in error body', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.body.error.requestId).toBeDefined();
    expect(typeof res.body.error.requestId).toBe('string');
  });

  it('requestId in body matches X-Request-Id header', async () => {
    const res = await api.get('/api/v1/nonexistent');

    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('returns 404 for an unknown POST route', async () => {
    const res = await api.post('/api/v1/nonexistent').send({ foo: 'bar' });

    expect(res.status).toBe(404);
  });

  it('returns NOT_FOUND code for an unknown POST route', async () => {
    const res = await api.post('/api/v1/nonexistent').send({ foo: 'bar' });

    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 for a route at a completely unknown path prefix', async () => {
    const res = await api.get('/completely/unknown/path');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
