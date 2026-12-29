import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Unit tests for src/middleware/csrfProtection.js (AC16).
 *
 * The API's own origin is derived from req.protocol + req.get('host')
 * (honouring trust-proxy, already handled by Express when TRUST_PROXY is
 * set — see src/app.js). CORS_ORIGINS supplies the list of additional
 * allowed origins (e.g. the frontend dev server).
 */
function mockConfig(corsOrigins = []) {
  vi.doMock('../../src/config/index.js', () => ({
    default: Object.freeze({
      NODE_ENV: 'test',
      CORS_ORIGINS: corsOrigins,
    }),
  }));
}

function createReq({ method, headers = {}, protocol = 'https', host = 'api.example.com' }) {
  return {
    method,
    headers,
    protocol,
    get(name) {
      if (name.toLowerCase() === 'host') return host;
      return undefined;
    },
  };
}

function createRes() {
  return {};
}

beforeEach(() => {
  vi.resetModules();
});

describe('csrfProtection (AC16)', () => {
  describe('safe methods always pass', () => {
    it.each(['GET', 'HEAD', 'OPTIONS'])('%s passes without the custom header', async (method) => {
      mockConfig([]);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({ method, headers: {} });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      expect(next).toHaveBeenCalledWith();
    });
  });

  describe('unsafe methods require the custom header', () => {
    it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
      '%s without X-Requested-With is rejected with 403 FORBIDDEN',
      async (method) => {
        mockConfig([]);
        const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
        const req = createReq({ method, headers: {} });
        const next = vi.fn();

        csrfProtection(req, createRes(), next);

        expect(next).toHaveBeenCalledTimes(1);
        const err = next.mock.calls[0][0];
        expect(err).toBeDefined();
        expect(err.status).toBe(403);
        expect(err.code).toBe('FORBIDDEN');
      },
    );

    it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
      '%s with the header and no Origin header passes (non-browser client)',
      async (method) => {
        mockConfig([]);
        const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
        const req = createReq({
          method,
          headers: { 'x-requested-with': 'XMLHttpRequest' },
        });
        const next = vi.fn();

        csrfProtection(req, createRes(), next);

        expect(next).toHaveBeenCalledWith();
      },
    );

    it('rejects with 403 when Origin is present but foreign', async () => {
      mockConfig([]);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({
        method: 'POST',
        headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'https://evil.example.com' },
        protocol: 'https',
        host: 'api.example.com',
      });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      const err = next.mock.calls[0][0];
      expect(err.status).toBe(403);
      expect(err.code).toBe('FORBIDDEN');
    });

    it('passes when Origin matches the API\'s own scheme and host', async () => {
      mockConfig([]);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({
        method: 'POST',
        headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'https://api.example.com' },
        protocol: 'https',
        host: 'api.example.com',
      });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('passes when Origin is listed in CORS_ORIGINS even if it differs from the API origin', async () => {
      mockConfig(['https://app.example.com']);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({
        method: 'POST',
        headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'https://app.example.com' },
        protocol: 'https',
        host: 'api.example.com',
      });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('rejects an Origin that matches neither own origin nor CORS_ORIGINS', async () => {
      mockConfig(['https://app.example.com']);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({
        method: 'POST',
        headers: { 'x-requested-with': 'XMLHttpRequest', origin: 'https://attacker.example.com' },
        protocol: 'https',
        host: 'api.example.com',
      });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      const err = next.mock.calls[0][0];
      expect(err.status).toBe(403);
    });

    it('error message is generic and does not reveal which check failed', async () => {
      mockConfig([]);
      const { csrfProtection } = await import('../../src/middleware/csrfProtection.js');
      const req = createReq({ method: 'POST', headers: {} });
      const next = vi.fn();

      csrfProtection(req, createRes(), next);

      const err = next.mock.calls[0][0];
      expect(err.message).not.toMatch(/X-Requested-With/i);
      expect(err.message).not.toMatch(/origin/i);
    });
  });
});
