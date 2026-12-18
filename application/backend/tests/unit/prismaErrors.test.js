import { describe, it, expect } from 'vitest';
import { Prisma } from '@prisma/client';
import { mapPrismaError } from '../../src/utils/prismaErrors.js';

/**
 * Unit tests for the Prisma error mapper (AC11).
 *
 * Tests verify that each Prisma error class and code maps to the correct
 * HTTP status and error code, and that no SQL, raw messages, or field values
 * leak into responses.
 */

function makeKnownRequestError(code, meta = {}) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: '0.0.0',
    meta,
  });
}

describe('mapPrismaError (AC11)', () => {
  // -------------------------------------------------------------------------
  // P2002 — unique constraint violation
  // -------------------------------------------------------------------------
  describe('P2002 unique constraint violation', () => {
    it('returns 409 status', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      expect(result.status).toBe(409);
    });

    it('returns CONFLICT code', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      expect(result.code).toBe('CONFLICT');
    });

    it('includes field names from meta.target in details', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      expect(result.details).toBeDefined();
      expect(result.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'email' })]),
      );
    });

    it('includes each field from a multi-field target', () => {
      const err = makeKnownRequestError('P2002', { target: ['email', 'employeeCode'] });
      const result = mapPrismaError(err);
      const fields = result.details.map((d) => d.field);
      expect(fields).toContain('email');
      expect(fields).toContain('employeeCode');
    });

    it('details contain only field and message — no field values', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      const serialized = JSON.stringify(result);
      // Verify no value like an email address leaked in
      expect(serialized).not.toContain('@');
      expect(serialized).not.toContain('admin');
    });

    it('message does not contain raw Prisma error text', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      expect(result.message).not.toMatch(/Unique constraint failed/i);
      expect(result.message).not.toContain('Prisma');
      expect(result.message).not.toContain('P2002');
    });

    it('handles missing meta.target gracefully (no crash)', () => {
      const err = makeKnownRequestError('P2002', {});
      const result = mapPrismaError(err);
      expect(result).not.toBeNull();
      expect(result.status).toBe(409);
    });

    it('handles non-array meta.target gracefully', () => {
      const err = makeKnownRequestError('P2002', { target: 'email' });
      const result = mapPrismaError(err);
      expect(result).not.toBeNull();
      expect(result.status).toBe(409);
    });
  });

  // -------------------------------------------------------------------------
  // P2025 — record not found
  // -------------------------------------------------------------------------
  describe('P2025 record not found', () => {
    it('returns 404 status', () => {
      const err = makeKnownRequestError('P2025');
      const result = mapPrismaError(err);
      expect(result.status).toBe(404);
    });

    it('returns NOT_FOUND code', () => {
      const err = makeKnownRequestError('P2025');
      const result = mapPrismaError(err);
      expect(result.code).toBe('NOT_FOUND');
    });

    it('message does not contain raw Prisma text', () => {
      const err = makeKnownRequestError('P2025');
      const result = mapPrismaError(err);
      expect(result.message).not.toContain('P2025');
      expect(result.message).not.toContain('Record to update not found');
    });
  });

  // -------------------------------------------------------------------------
  // P2003 — foreign key constraint violation
  // -------------------------------------------------------------------------
  describe('P2003 foreign key constraint violation', () => {
    it('returns 409 status', () => {
      const err = makeKnownRequestError('P2003');
      const result = mapPrismaError(err);
      expect(result.status).toBe(409);
    });

    it('returns CONFLICT code', () => {
      const err = makeKnownRequestError('P2003');
      const result = mapPrismaError(err);
      expect(result.code).toBe('CONFLICT');
    });

    it('message does not expose FK SQL or Prisma internals', () => {
      const err = makeKnownRequestError('P2003');
      const result = mapPrismaError(err);
      expect(result.message).not.toMatch(/Foreign key constraint/i);
      expect(result.message).not.toContain('P2003');
      expect(result.message).not.toContain('SQL');
    });
  });

  // -------------------------------------------------------------------------
  // P2000 / P2006 — value too long / invalid value
  // -------------------------------------------------------------------------
  describe('P2000 value too long', () => {
    it('returns 400 status', () => {
      const err = makeKnownRequestError('P2000');
      expect(mapPrismaError(err).status).toBe(400);
    });

    it('returns VALIDATION_ERROR code', () => {
      const err = makeKnownRequestError('P2000');
      expect(mapPrismaError(err).code).toBe('VALIDATION_ERROR');
    });
  });

  describe('P2006 invalid value', () => {
    it('returns 400 status', () => {
      const err = makeKnownRequestError('P2006');
      expect(mapPrismaError(err).status).toBe(400);
    });

    it('returns VALIDATION_ERROR code', () => {
      const err = makeKnownRequestError('P2006');
      expect(mapPrismaError(err).code).toBe('VALIDATION_ERROR');
    });
  });

  // -------------------------------------------------------------------------
  // Connection / timeout errors
  // -------------------------------------------------------------------------
  describe('PrismaClientInitializationError (connection/timeout)', () => {
    it('returns 503 status', () => {
      const err = new Prisma.PrismaClientInitializationError('Connection error', '0.0.0');
      expect(mapPrismaError(err).status).toBe(503);
    });

    it('returns SERVICE_UNAVAILABLE code', () => {
      const err = new Prisma.PrismaClientInitializationError('Connection error', '0.0.0');
      expect(mapPrismaError(err).code).toBe('SERVICE_UNAVAILABLE');
    });

    it('message is generic and does not expose connection details', () => {
      const err = new Prisma.PrismaClientInitializationError(
        'Failed to connect to db-host.internal:5432',
        '0.0.0',
      );
      const result = mapPrismaError(err);
      expect(result.message).not.toContain('db-host.internal');
      expect(result.message).not.toContain('5432');
      expect(result.message).not.toContain('Failed to connect');
    });
  });

  describe('PrismaClientRustPanicError', () => {
    it('returns 503 status', () => {
      const err = new Prisma.PrismaClientRustPanicError('Panic occurred', '0.0.0');
      expect(mapPrismaError(err).status).toBe(503);
    });

    it('returns SERVICE_UNAVAILABLE code', () => {
      const err = new Prisma.PrismaClientRustPanicError('Panic occurred', '0.0.0');
      expect(mapPrismaError(err).code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  describe('PrismaClientUnknownRequestError', () => {
    it('returns 503 status', () => {
      const err = new Prisma.PrismaClientUnknownRequestError('Unknown request error', {
        clientVersion: '0.0.0',
      });
      expect(mapPrismaError(err).status).toBe(503);
    });

    it('returns SERVICE_UNAVAILABLE code', () => {
      const err = new Prisma.PrismaClientUnknownRequestError('Unknown request error', {
        clientVersion: '0.0.0',
      });
      expect(mapPrismaError(err).code).toBe('SERVICE_UNAVAILABLE');
    });
  });

  // -------------------------------------------------------------------------
  // Errors that should return null (fall-through to 500)
  // -------------------------------------------------------------------------
  describe('errors that fall through to 500 (return null)', () => {
    it('returns null for PrismaClientValidationError', () => {
      const err = new Prisma.PrismaClientValidationError('Bad query construction', {
        clientVersion: '0.0.0',
      });
      expect(mapPrismaError(err)).toBeNull();
    });

    it('returns null for an unrecognised known-request error code', () => {
      const err = makeKnownRequestError('P9999');
      expect(mapPrismaError(err)).toBeNull();
    });

    it('returns null for a plain Error', () => {
      expect(mapPrismaError(new Error('generic error'))).toBeNull();
    });

    it('returns null for null', () => {
      expect(mapPrismaError(null)).toBeNull();
    });

    it('returns null for undefined', () => {
      expect(mapPrismaError(undefined)).toBeNull();
    });

    it('returns null for a string', () => {
      expect(mapPrismaError('string error')).toBeNull();
    });

    it('returns null for a number', () => {
      expect(mapPrismaError(42)).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // No internal details ever leak
  // -------------------------------------------------------------------------
  describe('no internal details leak in any mapped response', () => {
    it('P2002 response does not contain SQL keyword "INSERT"', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      expect(JSON.stringify(result)).not.toMatch(/INSERT|SELECT|UPDATE|DELETE/i);
    });

    it('P2003 response does not contain table name from meta', () => {
      const err = makeKnownRequestError('P2003', {
        field_name: 'employees_department_id_fkey',
      });
      const result = mapPrismaError(err);
      // Field name from meta should not appear in the response
      expect(JSON.stringify(result)).not.toContain('employees_department_id_fkey');
    });

    it('no mapped error includes a stack trace', () => {
      const err = makeKnownRequestError('P2002', { target: ['email'] });
      const result = mapPrismaError(err);
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain('at Object');
      expect(serialized).not.toContain('.test.js');
    });
  });
});
