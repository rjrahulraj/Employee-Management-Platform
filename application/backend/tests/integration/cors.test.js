import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

/**
 * Mock the config module so CORS_ORIGINS has a known test origin.
 * This must be hoisted (vi.mock is hoisted automatically) so it applies
 * to all transitive imports, including security.js which reads config.CORS_ORIGINS.
 */
vi.mock('../../src/config/index.js', () => ({
  default: Object.freeze({
    NODE_ENV: 'test',
    PORT: 3000,
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: ['http://allowed.example.com'],
    CORS_CREDENTIALS: false,
    TRUST_PROXY: 'false',
    BODY_LIMIT: '100kb',
    SHUTDOWN_TIMEOUT_MS: 10000,
  }),
}));

// Import createApp after the mock so it picks up the mocked config
import { createApp } from '../../src/app.js';

const app = createApp();
const api = request(app);

describe('CORS middleware (AC13)', () => {
  describe('request from a listed origin', () => {
    it('responds with Access-Control-Allow-Origin set to the listed origin', async () => {
      const res = await api.get('/api/v1/health').set('Origin', 'http://allowed.example.com');

      expect(res.headers['access-control-allow-origin']).toBe('http://allowed.example.com');
    });

    it('does not respond with a wildcard Allow-Origin for a listed origin', async () => {
      const res = await api.get('/api/v1/health').set('Origin', 'http://allowed.example.com');

      expect(res.headers['access-control-allow-origin']).not.toBe('*');
    });
  });

  describe('request from an unlisted origin', () => {
    it('does not set Access-Control-Allow-Origin for an unlisted origin', async () => {
      const res = await api.get('/api/v1/health').set('Origin', 'http://evil.example.com');

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('request still completes (server does not reject — browser is responsible)', async () => {
      // The CORS spec works by the browser honoring the missing ACAO header.
      // The server responds, but without the header the browser blocks it.
      const res = await api.get('/api/v1/health').set('Origin', 'http://evil.example.com');

      // Supertest can still read the response; the important check is the missing header
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('request without an Origin header (same-origin)', () => {
    it('succeeds and returns 200', async () => {
      const res = await api.get('/api/v1/health');

      expect(res.status).toBe(200);
    });

    it('does not set Access-Control-Allow-Origin when no Origin header is sent', async () => {
      const res = await api.get('/api/v1/health');

      // No CORS header needed for same-origin requests
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('preflight OPTIONS request from a listed origin', () => {
    it('returns 2xx for an OPTIONS preflight from a listed origin', async () => {
      const res = await api
        .options('/api/v1/health')
        .set('Origin', 'http://allowed.example.com')
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'Content-Type');

      expect(res.status).toBeGreaterThanOrEqual(200);
      expect(res.status).toBeLessThan(300);
    });

    it('preflight response includes Access-Control-Allow-Origin for a listed origin', async () => {
      const res = await api
        .options('/api/v1/health')
        .set('Origin', 'http://allowed.example.com')
        .set('Access-Control-Request-Method', 'GET');

      expect(res.headers['access-control-allow-origin']).toBe('http://allowed.example.com');
    });

    // Spec 03: state-changing requests must send X-Requested-With, so a
    // cross-origin preflight has to allow it.
    it('allows X-Requested-With alongside the other request headers', async () => {
      const res = await api
        .options('/api/v1/auth/login')
        .set('Origin', 'http://allowed.example.com')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-requested-with');

      const allowed = (res.headers['access-control-allow-headers'] ?? '')
        .split(',')
        .map((header) => header.trim().toLowerCase());
      expect(allowed).toEqual(
        expect.arrayContaining([
          'content-type',
          'authorization',
          'x-request-id',
          'x-requested-with',
        ]),
      );
    });
  });

  describe('wildcard Access-Control-Allow-Origin is never used', () => {
    it('does not return Access-Control-Allow-Origin: * for any request', async () => {
      const resListed = await api.get('/api/v1/health').set('Origin', 'http://allowed.example.com');

      const resUnlisted = await api.get('/api/v1/health').set('Origin', 'http://evil.example.com');

      const resNoOrigin = await api.get('/api/v1/health');

      expect(resListed.headers['access-control-allow-origin']).not.toBe('*');
      expect(resUnlisted.headers['access-control-allow-origin']).not.toBe('*');
      expect(resNoOrigin.headers['access-control-allow-origin']).not.toBe('*');
    });
  });
});
