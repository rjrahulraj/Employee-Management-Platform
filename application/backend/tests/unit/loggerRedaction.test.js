import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Redaction of the real application logger (Feature 11). logger.test.js checks a
 * copy of the settings; here only pino's output is redirected, as in
 * authEndpointsLogging.test.js, so src/utils/logger.js itself is under test.
 */
const hoisted = vi.hoisted(() => ({ lines: [] }));

vi.mock('pino', async () => {
  const actual = await vi.importActual('pino');
  const { Writable } = await import('stream');
  const stream = new Writable({
    write(chunk, _enc, done) {
      hoisted.lines.push(chunk.toString());
      done();
    },
  });
  return {
    ...actual,
    // Tests run with LOG_LEVEL=silent; force everything to be captured.
    default: (options) => actual.default({ ...options, level: 'trace' }, stream),
  };
});

const { default: logger } = await import('../../src/utils/logger.js');

describe('application logger redaction', () => {
  const SECRET = 'needle-synthetic-secret-value';
  const FIELDS = ['password', 'passwordHash', 'token', 'accessToken', 'refreshToken'];

  beforeEach(() => {
    hoisted.lines.length = 0;
  });

  function log(payload) {
    logger.info(payload, 'synthetic entry');
    expect(hoisted.lines).toHaveLength(1);
    return { entry: JSON.parse(hoisted.lines[0]), raw: hoisted.lines[0] };
  }

  it.each(FIELDS)('redacts a top-level %s', (field) => {
    const { entry, raw } = log({ [field]: SECRET });

    expect(entry[field]).toBe('[REDACTED]');
    expect(raw).not.toContain(SECRET);
  });

  it.each(FIELDS)('redacts %s nested one level', (field) => {
    const { entry, raw } = log({ payload: { [field]: SECRET } });

    expect(entry.payload[field]).toBe('[REDACTED]');
    expect(raw).not.toContain(SECRET);
  });

  it.each(['authorization', 'cookie', 'set-cookie'])('redacts the %s request header', (header) => {
    const { entry, raw } = log({ req: { headers: { [header]: SECRET } } });

    expect(entry.req.headers[header]).toBe('[REDACTED]');
    expect(raw).not.toContain(SECRET);
  });

  it('redacts the set-cookie response header', () => {
    const { entry, raw } = log({ res: { headers: { 'set-cookie': [SECRET] } } });

    expect(entry.res.headers['set-cookie']).toBe('[REDACTED]');
    expect(raw).not.toContain(SECRET);
  });

  it('keeps operational fields', () => {
    const { entry } = log({ requestId: 'req-12345678', errorName: 'SyntheticError' });

    expect(entry).toMatchObject({ requestId: 'req-12345678', errorName: 'SyntheticError' });
  });
});
