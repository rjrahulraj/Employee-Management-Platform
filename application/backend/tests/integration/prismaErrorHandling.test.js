import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { requestId } from '../../src/middleware/requestId.js';
import { resetDb, prisma } from '../helpers/db.js';

/**
 * Integration tests for Prisma error handling through the HTTP pipeline (AC11).
 *
 * Uses a minimal Express app with the real errorHandler middleware and
 * test-only routes that throw specific Prisma errors. Verifies that each
 * error class produces the correct HTTP status and error code, with no SQL,
 * raw Prisma messages, or field values in the response.
 */

function buildTestApp(routeHandler) {
  const app = express();
  app.use(requestId);
  app.get('/test', (req, res, next) => {
    try {
      routeHandler(req, res, next);
    } catch (err) {
      next(err);
    }
  });
  // For async route handlers
  app.get('/test-async', async (req, res, next) => {
    try {
      await routeHandler(req, res, next);
    } catch (err) {
      next(err);
    }
  });
  // eslint-disable-next-line no-unused-vars
  app.use(errorHandler);
  return app;
}

function makeKnownRequestError(code, meta = {}) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: '0.0.0',
    meta,
  });
}

describe('Prisma error handling through HTTP pipeline (AC11)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  // -------------------------------------------------------------------------
  // P2002 through HTTP
  // -------------------------------------------------------------------------
  describe('P2002 unique constraint violation', () => {
    it('returns 409', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(409);
    });

    it('returns CONFLICT code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('includes field name in details', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.details).toBeDefined();
      const fields = res.body.error.details.map((d) => d.field);
      expect(fields).toContain('email');
    });

    it('does not include any email value in the response', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('@example.com');
    });

    it('does not include raw Prisma error text', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('Unique constraint failed');
      expect(bodyStr).not.toContain('P2002');
    });

    it('does not include SQL', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2002', { target: ['email'] }));
      });
      const res = await request(app).get('/test');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toMatch(/INSERT|SELECT|UPDATE|DELETE|WHERE/i);
    });
  });

  // -------------------------------------------------------------------------
  // P2025 through HTTP
  // -------------------------------------------------------------------------
  describe('P2025 record not found', () => {
    it('returns 404', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2025'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(404);
    });

    it('returns NOT_FOUND code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2025'));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // -------------------------------------------------------------------------
  // P2003 through HTTP
  // -------------------------------------------------------------------------
  describe('P2003 foreign key constraint', () => {
    it('returns 409', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2003'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(409);
    });

    it('returns CONFLICT code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2003'));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });

  // -------------------------------------------------------------------------
  // P2000 / P2006 through HTTP
  // -------------------------------------------------------------------------
  describe('P2000 / P2006 validation errors', () => {
    it('P2000 returns 400', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2000'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(400);
    });

    it('P2000 returns VALIDATION_ERROR code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2000'));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('P2006 returns 400', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(makeKnownRequestError('P2006'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(400);
    });
  });

  // -------------------------------------------------------------------------
  // Connection errors through HTTP
  // -------------------------------------------------------------------------
  describe('PrismaClientInitializationError (connection error)', () => {
    it('returns 503', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(new Prisma.PrismaClientInitializationError("P1001: Can't reach database", '0.0.0'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(503);
    });

    it('returns SERVICE_UNAVAILABLE code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(new Prisma.PrismaClientInitializationError("P1001: Can't reach database", '0.0.0'));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('does not expose internal error message', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(
          new Prisma.PrismaClientInitializationError(
            'Connection refused at db-prod.internal:5432',
            '0.0.0',
          ),
        );
      });
      const res = await request(app).get('/test');
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('db-prod.internal');
      expect(bodyStr).not.toContain('5432');
    });
  });

  // -------------------------------------------------------------------------
  // Unexpected errors fall through to 500
  // -------------------------------------------------------------------------
  describe('unexpected / unrecognised errors → 500', () => {
    it('plain Error returns 500', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(new Error('unexpected DB failure'));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(500);
    });

    it('plain Error returns INTERNAL_ERROR code', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(new Error('unexpected DB failure'));
      });
      const res = await request(app).get('/test');
      expect(res.body.error.code).toBe('INTERNAL_ERROR');
    });

    it('PrismaClientValidationError falls through to 500', async () => {
      const app = buildTestApp((_req, _res, next) => {
        next(new Prisma.PrismaClientValidationError('Bad query', { clientVersion: '0.0.0' }));
      });
      const res = await request(app).get('/test');
      expect(res.status).toBe(500);
    });
  });

  // -------------------------------------------------------------------------
  // No stack traces or SQL in any error response
  // -------------------------------------------------------------------------
  describe('no internal details in any error response', () => {
    const errorCases = [
      { name: 'P2002', err: () => makeKnownRequestError('P2002', { target: ['email'] }) },
      { name: 'P2025', err: () => makeKnownRequestError('P2025') },
      { name: 'P2003', err: () => makeKnownRequestError('P2003') },
      {
        name: 'InitError',
        err: () => new Prisma.PrismaClientInitializationError('DB error', '0.0.0'),
      },
      { name: 'PlainError', err: () => new Error('internal detail') },
    ];

    for (const { name, err } of errorCases) {
      it(`${name} response has no stack trace`, async () => {
        const app = buildTestApp((_req, _res, next) => next(err()));
        const res = await request(app).get('/test');
        const bodyStr = JSON.stringify(res.body);
        expect(bodyStr).not.toContain('.test.js');
        expect(bodyStr).not.toContain('at Object');
        expect(bodyStr).not.toContain('stack');
      });
    }
  });

  // -------------------------------------------------------------------------
  // Real DB duplicate triggers P2002 through Prisma
  // -------------------------------------------------------------------------
  describe('real DB duplicate through Prisma', () => {
    it('inserting a duplicate department name returns 409 CONFLICT from errorHandler', async () => {
      // Create a duplicate via Prisma and verify the mapped error
      await prisma.department.create({ data: { name: 'UniqueDeptName' } });

      let caughtError;
      try {
        await prisma.department.create({ data: { name: 'UniqueDeptName' } });
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).toBeDefined();
      expect(caughtError.code).toBe('P2002');

      // Now push through the HTTP error handler
      const app = buildTestApp((_req, _res, next) => next(caughtError));
      const res = await request(app).get('/test');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });
  });
});
