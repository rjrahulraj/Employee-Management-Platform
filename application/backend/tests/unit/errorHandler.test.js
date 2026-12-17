import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Hoist logger mock — must be before the import of errorHandler
vi.mock('../../src/utils/logger.js', () => ({
  default: { error: vi.fn(), info: vi.fn() },
}));

// Live variable lets individual tests change NODE_ENV without re-importing
let mockNodeEnv = 'test';
vi.mock('../../src/config/index.js', () => ({
  get default() {
    return { NODE_ENV: mockNodeEnv };
  },
}));

import { errorHandler } from '../../src/middleware/errorHandler.js';
import { AppError } from '../../src/utils/AppError.js';
import logger from '../../src/utils/logger.js';

/**
 * Builds a minimal mock Express res with json() and status() chaining.
 * Captures the JSON body passed to json() for assertion.
 */
function buildMockRes() {
  const res = {};
  res.json = vi.fn().mockReturnThis();
  res.status = vi.fn().mockReturnValue(res);
  return res;
}

/**
 * Builds a minimal mock Express req with an optional requestId.
 */
function buildMockReq(requestId = 'test-request-id') {
  return { requestId };
}

describe('errorHandler', () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    mockNodeEnv = 'test';
    req = buildMockReq();
    res = buildMockRes();
    next = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    mockNodeEnv = 'test';
  });

  describe('AppError handling', () => {
    it('returns the AppError status code', () => {
      const err = new AppError(404, 'NOT_FOUND', 'Resource not found');

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('returns the AppError code in the response body', () => {
      const err = new AppError(404, 'NOT_FOUND', 'Resource not found');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('NOT_FOUND');
    });

    it('returns the AppError message in the response body', () => {
      const err = new AppError(409, 'CONFLICT', 'Email already exists');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.message).toBe('Email already exists');
    });

    it('includes details in the response when AppError has details', () => {
      const details = [{ field: 'body.email', message: 'Invalid email' }];
      const err = new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details);

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.details).toEqual(details);
    });

    it('omits details from the response when AppError has no details', () => {
      const err = new AppError(404, 'NOT_FOUND', 'Resource not found');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error).not.toHaveProperty('details');
    });

    it('includes requestId from req in the response', () => {
      req.requestId = 'my-unique-id-123';
      const err = new AppError(404, 'NOT_FOUND', 'Resource not found');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.requestId).toBe('my-unique-id-123');
    });

    it('sets success:false in the response body', () => {
      const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.success).toBe(false);
    });
  });

  describe('body-parser error: entity.parse.failed', () => {
    it('returns 400 status', () => {
      const err = Object.assign(new SyntaxError('Unexpected token'), {
        type: 'entity.parse.failed',
        status: 400,
      });

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
    });

    it('returns VALIDATION_ERROR code', () => {
      const err = Object.assign(new SyntaxError('Unexpected token'), {
        type: 'entity.parse.failed',
        status: 400,
      });

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns message containing "Invalid JSON"', () => {
      const err = Object.assign(new SyntaxError('Unexpected token'), {
        type: 'entity.parse.failed',
        status: 400,
      });

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.message).toContain('Invalid JSON');
    });
  });

  describe('body-parser error: entity.too.large', () => {
    it('returns 413 status for entity.too.large error type', () => {
      const err = Object.assign(new Error('Request body too large'), {
        type: 'entity.too.large',
        status: 413,
      });

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(413);
    });

    it('returns PAYLOAD_TOO_LARGE code for entity.too.large', () => {
      const err = Object.assign(new Error('Request body too large'), {
        type: 'entity.too.large',
        status: 413,
      });

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('returns 413 status when err.status === 413 (without entity.too.large type)', () => {
      const err = Object.assign(new Error('Too large'), { status: 413 });

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(413);
    });

    it('returns PAYLOAD_TOO_LARGE code when err.status === 413', () => {
      const err = Object.assign(new Error('Too large'), { status: 413 });

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('unexpected Error handling', () => {
    it('returns 500 status for an unexpected Error', () => {
      const err = new Error('Database connection failed');

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(500);
    });

    it('returns INTERNAL_ERROR code for an unexpected Error', () => {
      const err = new Error('Database connection failed');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('INTERNAL_ERROR');
    });

    it('returns the original error message in test/dev mode', () => {
      mockNodeEnv = 'test';
      const err = new Error('Secret DB error details');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.message).toBe('Secret DB error details');
    });

    it('returns a generic message in production mode instead of real error message', () => {
      mockNodeEnv = 'production';
      const err = new Error('Secret DB error details');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.message).toBe('An unexpected error occurred');
      expect(body.message).not.toContain('Secret DB error details');
    });

    it('calls logger.error for unexpected errors', () => {
      const err = new Error('Unexpected');

      errorHandler(err, req, res, next);

      expect(logger.error).toHaveBeenCalled();
    });

    it('handles a thrown non-Error value (string) with 500', () => {
      const err = 'something went wrong as string';

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(500);
      const body = res.json.mock.calls[0][0];
      expect(body.error.code).toBe('INTERNAL_ERROR');
    });

    it('returns generic message for non-Error thrown in production', () => {
      mockNodeEnv = 'production';
      const err = 'string error';

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.message).toBe('An unexpected error occurred');
    });
  });

  describe('stack trace not in response', () => {
    it('does not include stack trace in the response body for AppError', () => {
      const err = new AppError(400, 'VALIDATION_ERROR', 'Bad input');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(JSON.stringify(body)).not.toContain('at ');
    });

    it('does not include stack trace in the response body for unexpected errors in test mode', () => {
      mockNodeEnv = 'test';
      const err = new Error('Unexpected');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain('err.stack');
      // Verify the body has no key named 'stack'
      expect(body).not.toHaveProperty('stack');
      expect(body.error).not.toHaveProperty('stack');
    });

    it('does not include stack trace in the response body in production mode', () => {
      mockNodeEnv = 'production';
      const err = new Error('Unexpected');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body).not.toHaveProperty('stack');
      expect(body.error).not.toHaveProperty('stack');
    });
  });

  describe('requestId in error response', () => {
    it('always includes req.requestId in the error response', () => {
      req.requestId = 'unique-req-id-abc';
      const err = new Error('Boom');

      errorHandler(err, req, res, next);

      const body = res.json.mock.calls[0][0];
      expect(body.error.requestId).toBe('unique-req-id-abc');
    });
  });
});
