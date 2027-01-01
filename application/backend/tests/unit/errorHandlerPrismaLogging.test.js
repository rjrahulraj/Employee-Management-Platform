import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';

/**
 * Logging of database failures (Feature 11): a Prisma error answered with a 5xx
 * must leave an operational trace that holds no raw database message.
 */

vi.mock('../../src/utils/logger.js', () => ({
  default: { fatal: vi.fn(), error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

let mockNodeEnv = 'test';
vi.mock('../../src/config/index.js', () => ({
  get default() {
    return { NODE_ENV: mockNodeEnv };
  },
}));

import { errorHandler } from '../../src/middleware/errorHandler.js';
import logger from '../../src/utils/logger.js';

const REQUEST_ID = 'prisma-log-request-1';
const RAW_MESSAGE = "Can't reach db.internal:5432; query values: needle-person@example.com";

const CASES = [
  {
    name: 'PrismaClientInitializationError',
    code: 'P1001',
    create: () => new Prisma.PrismaClientInitializationError(RAW_MESSAGE, '0.0.0', 'P1001'),
  },
  {
    name: 'PrismaClientUnknownRequestError',
    create: () =>
      new Prisma.PrismaClientUnknownRequestError(RAW_MESSAGE, { clientVersion: '0.0.0' }),
  },
  {
    name: 'PrismaClientRustPanicError',
    create: () => new Prisma.PrismaClientRustPanicError(RAW_MESSAGE, '0.0.0'),
  },
];

/** Everything reachable from a logged value, including an Error's hidden fields. */
function flatten(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return String(value);
  if (seen.has(value)) return '';
  seen.add(value);
  const hidden = value instanceof Error ? ['name', 'message', 'stack'] : [];
  return [...new Set([...hidden, ...Object.getOwnPropertyNames(value)])]
    .map((key) => `${key}=${flatten(value[key], seen)}`)
    .join(' ');
}

function handle(err) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  errorHandler(err, { requestId: REQUEST_ID }, res, vi.fn());
  return res;
}

describe.each(['test', 'production'])('errorHandler database logging (NODE_ENV=%s)', (nodeEnv) => {
  beforeEach(() => {
    mockNodeEnv = nodeEnv;
    vi.clearAllMocks();
  });

  describe.each(CASES)('$name', ({ name, code, create }) => {
    it('logs the request id, error name and code at error level', () => {
      handle(create());

      expect(logger.error).toHaveBeenCalledTimes(1);
      const [fields] = logger.error.mock.calls[0];
      expect(fields).toMatchObject({ requestId: REQUEST_ID });
      const logged = flatten(logger.error.mock.calls[0]);
      expect(logged).toContain(name);
      if (code) expect(logged).toContain(code);
    });

    it('never logs the raw Prisma message', () => {
      handle(create());

      expect(logger.error).toHaveBeenCalled();
      const logged = Object.values(logger)
        .flatMap((method) => method.mock.calls)
        .map((call) => flatten(call))
        .join('\n');
      expect(logged).not.toContain('db.internal');
      expect(logged).not.toContain('needle-person@example.com');
    });

    it('still answers a safe 503', () => {
      const res = handle(create());

      expect(res.status).toHaveBeenCalledWith(503);
      const [body] = res.json.mock.calls[0];
      expect(body.error).toEqual({ code: 'SERVICE_UNAVAILABLE', requestId: REQUEST_ID });
      expect(JSON.stringify(body)).not.toMatch(/db\.internal|needle|Prisma/);
    });
  });
});

// Prisma errors with no specific mapping fall through to the generic 500. Their
// messages quote query values, so no environment may log or return them.
const UNMAPPED_CASES = [
  {
    name: 'PrismaClientValidationError',
    create: () => new Prisma.PrismaClientValidationError(RAW_MESSAGE, { clientVersion: '0.0.0' }),
  },
  {
    name: 'PrismaClientKnownRequestError',
    code: 'P2010',
    create: () =>
      new Prisma.PrismaClientKnownRequestError(RAW_MESSAGE, {
        code: 'P2010',
        clientVersion: '0.0.0',
        meta: { message: RAW_MESSAGE },
      }),
  },
];

describe.each(['test', 'development', 'production'])(
  'errorHandler unmapped database errors (NODE_ENV=%s)',
  (nodeEnv) => {
    beforeEach(() => {
      mockNodeEnv = nodeEnv;
      vi.clearAllMocks();
    });

    describe.each(UNMAPPED_CASES)('$name', ({ name, code, create }) => {
      it('logs only the request id, error name and code at error level', () => {
        handle(create());

        expect(logger.error).toHaveBeenCalledTimes(1);
        const [fields, text, ...rest] = logger.error.mock.calls[0];
        expect(fields).toEqual({ requestId: REQUEST_ID, errorName: name, errorCode: code });
        expect(typeof text).toBe('string');
        expect(rest).toEqual([]);
      });

      it('never logs the raw Prisma message', () => {
        handle(create());

        expect(logger.error).toHaveBeenCalled();
        const logged = Object.values(logger)
          .flatMap((method) => method.mock.calls)
          .map((call) => flatten(call))
          .join('\n');
        expect(logged).not.toContain('db.internal');
        expect(logged).not.toContain('needle-person@example.com');
      });

      it('answers a generic 500 without the raw message', () => {
        const res = handle(create());

        expect(res.status).toHaveBeenCalledWith(500);
        const [body] = res.json.mock.calls[0];
        expect(body).toMatchObject({ success: false, message: 'An unexpected error occurred' });
        expect(body.error).toEqual({ code: 'INTERNAL_ERROR', requestId: REQUEST_ID });
        expect(JSON.stringify(body)).not.toMatch(/db\.internal|needle|Prisma/);
      });
    });

    it('keeps the previous behaviour for a non-Prisma error', () => {
      const err = new Error('synthetic non-database failure');

      const res = handle(err);

      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error.mock.calls[0][0]).toEqual({ err, requestId: REQUEST_ID });
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json.mock.calls[0][0].message).toBe(
        nodeEnv === 'production' ? 'An unexpected error occurred' : err.message,
      );
    });
  },
);
