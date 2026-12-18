import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import prisma from '../../src/config/prisma.js';

/**
 * Integration tests for GET /api/v1/health/ready (AC10).
 *
 * Runs against the real test database (applied by globalSetup via
 * prisma migrate deploy). The DB-unavailable and timeout cases are
 * exercised by spying on prisma.$queryRaw.
 */

const app = createApp();
const api = request(app);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/v1/health/ready (AC10)', () => {
  // -------------------------------------------------------------------------
  // DB reachable — happy path
  // -------------------------------------------------------------------------
  describe('when DB is reachable', () => {
    it('returns HTTP 200', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.status).toBe(200);
    });

    it('returns success:true', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.body.success).toBe(true);
    });

    it('returns message "Service is ready"', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.body.message).toBe('Service is ready');
    });

    it('returns data.status of "ready"', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.body.data?.status).toBe('ready');
    });

    it('requires no authentication', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    });

    it('includes X-Request-Id header', async () => {
      const res = await api.get('/api/v1/health/ready');
      expect(res.headers['x-request-id']).toBeDefined();
    });

    it('does not expose DB credentials or connection info in the body', async () => {
      const res = await api.get('/api/v1/health/ready');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('postgres');
      expect(bodyStr).not.toContain('localhost');
      expect(bodyStr).not.toContain('5432');
      expect(bodyStr).not.toContain('DATABASE_URL');
    });
  });

  // -------------------------------------------------------------------------
  // DB unavailable — error path
  // -------------------------------------------------------------------------
  describe('when DB query rejects', () => {
    it('returns HTTP 503', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
      const res = await api.get('/api/v1/health/ready');
      expect(res.status).toBe(503);
    });

    it('returns success:false', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
      const res = await api.get('/api/v1/health/ready');
      expect(res.body.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE code', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));
      const res = await api.get('/api/v1/health/ready');
      expect(res.body.error?.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('does not include connection details in the error body', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(
        new Error('Host emp-db.internal:5432 is unreachable'),
      );
      const res = await api.get('/api/v1/health/ready');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('emp-db.internal');
      expect(bodyStr).not.toContain('5432');
      expect(bodyStr).not.toContain('unreachable');
    });
  });

  // -------------------------------------------------------------------------
  // DB query hangs — real 2-second timeout fires
  // -------------------------------------------------------------------------
  describe('when DB query hangs', () => {
    // This test lets the real 2-second timeout in checkDatabaseReady() fire.
    // vi.useFakeTimers() is incompatible with Supertest's socket I/O layer, so
    // we use real timers here and allow up to 10 s for the test to complete.
    it('returns 503 after the 2-second timeout elapses', async () => {
      vi.spyOn(prisma, '$queryRaw').mockImplementation(
        () => new Promise(() => {}), // never resolves — real 2-second timeout will fire
      );

      const res = await api.get('/api/v1/health/ready');

      expect(res.status).toBe(503);
    }, 10000);
  });

  // -------------------------------------------------------------------------
  // Liveness endpoint is DB-independent
  // -------------------------------------------------------------------------
  describe('GET /api/v1/health (liveness) is unaffected by DB state', () => {
    it('still returns 200 when DB query rejects', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('DB down'));
      const res = await api.get('/api/v1/health');
      expect(res.status).toBe(200);
    });

    it('still returns success:true on /health when DB is down', async () => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('DB down'));
      const res = await api.get('/api/v1/health');
      expect(res.body.success).toBe(true);
    });
  });
});
