import { describe, it, expect } from 'vitest';
import { api } from '../helpers/app.js';

/**
 * Integration tests for security headers provided by helmet (AC12).
 * Verifies that the standard protective headers are present and that the
 * server does not advertise itself via X-Powered-By.
 */
describe('security headers (AC12)', () => {
  it('removes X-Powered-By header', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('sets X-Content-Type-Options header', async () => {
    const res = await api.get('/api/v1/health');

    expect(res.headers['x-content-type-options']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('sets X-Frame-Options header or Content-Security-Policy', async () => {
    const res = await api.get('/api/v1/health');

    // helmet sets at least one of these
    const hasXFrameOptions = res.headers['x-frame-options'] !== undefined;
    const hasCSP = res.headers['content-security-policy'] !== undefined;

    expect(hasXFrameOptions || hasCSP).toBe(true);
  });

  it('sets X-XSS-Protection or Strict-Transport-Security header', async () => {
    const res = await api.get('/api/v1/health');

    // helmet typically sets one of these
    const hasXXss = res.headers['x-xss-protection'] !== undefined;
    const hasHsts = res.headers['strict-transport-security'] !== undefined;

    expect(hasXXss || hasHsts).toBe(true);
  });

  it('sets at least 3 helmet-added security headers total', async () => {
    const res = await api.get('/api/v1/health');

    const helmetHeaders = [
      'x-content-type-options',
      'x-frame-options',
      'x-xss-protection',
      'strict-transport-security',
      'content-security-policy',
      'x-dns-prefetch-control',
      'x-download-options',
      'x-permitted-cross-domain-policies',
      'referrer-policy',
      'origin-agent-cluster',
      'cross-origin-opener-policy',
      'cross-origin-resource-policy',
      'cross-origin-embedder-policy',
    ];

    const presentCount = helmetHeaders.filter((h) => res.headers[h] !== undefined).length;

    expect(presentCount).toBeGreaterThanOrEqual(3);
  });
});
