import { describe, it, expect, vi } from 'vitest';
import { authorizeRoles } from '../../src/middleware/authorizeRoles.js';
import { AppError } from '../../src/utils/AppError.js';
import { HTTP_STATUS } from '../../src/constants/httpStatus.js';
import { ERROR_CODES } from '../../src/constants/errorCodes.js';

/**
 * Unit tests for src/middleware/authorizeRoles.js (AC15).
 */
function createReq(user) {
  return { user };
}

function createRes() {
  return {};
}

describe('authorizeRoles setup-time validation (AC15, fail closed)', () => {
  it('throws synchronously when called with no roles', () => {
    expect(() => authorizeRoles()).toThrow();
  });

  it('throws synchronously when called with an unknown role', () => {
    expect(() => authorizeRoles('SUPERADMIN')).toThrow();
  });

  it('throws synchronously when any argument in a mixed list is unknown', () => {
    expect(() => authorizeRoles('ADMIN', 'NOT_A_ROLE')).toThrow();
  });

  it('does not throw for a valid single role', () => {
    expect(() => authorizeRoles('ADMIN')).not.toThrow();
  });

  it('does not throw for multiple valid roles', () => {
    expect(() => authorizeRoles('ADMIN', 'HR')).not.toThrow();
  });
});

describe('authorizeRoles request-time behavior (AC15)', () => {
  it('calls next() with no error when req.user.role is in the allowed list', () => {
    const middleware = authorizeRoles('ADMIN', 'HR');
    const req = createReq({ id: 'u1', role: 'HR' });
    const next = vi.fn();

    middleware(req, createRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it('calls next(err) with a 403 FORBIDDEN AppError when the role is not allowed', () => {
    const middleware = authorizeRoles('ADMIN');
    const req = createReq({ id: 'u1', role: 'HR' });
    const next = vi.fn();

    middleware(req, createRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(HTTP_STATUS.FORBIDDEN);
    expect(err.code).toBe(ERROR_CODES.FORBIDDEN);
  });

  it('calls next(err) with a 401 UNAUTHENTICATED AppError when req.user is missing', () => {
    const middleware = authorizeRoles('ADMIN');
    const req = createReq(undefined);
    const next = vi.fn();

    middleware(req, createRes(), next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.status).toBe(HTTP_STATUS.UNAUTHORIZED);
    expect(err.code).toBe(ERROR_CODES.UNAUTHENTICATED);
  });

  it('calls next(err) with 401 when req.user is null', () => {
    const middleware = authorizeRoles('ADMIN');
    const req = createReq(null);
    const next = vi.fn();

    middleware(req, createRes(), next);

    const err = next.mock.calls[0][0];
    expect(err.status).toBe(HTTP_STATUS.UNAUTHORIZED);
  });
});
