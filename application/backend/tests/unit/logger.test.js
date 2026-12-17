import { describe, it, expect } from 'vitest';
import { createTestLogger } from '../helpers/logCapture.js';

/**
 * Tests the pino logger's redaction configuration as defined in AC14 and
 * src/utils/logger.js. Uses the in-memory log capture helper to verify that
 * sensitive fields are replaced with '[REDACTED]' and that log output is
 * valid structured JSON.
 */
describe('logger redaction (AC14)', () => {
  it('produces valid JSON output', () => {
    const { logger, logs } = createTestLogger();

    logger.info('test message');

    expect(logs.length).toBe(1);
    // The JSON.parse inside logCapture would have thrown if output was invalid JSON
    expect(typeof logs[0]).toBe('object');
  });

  it('includes the log message in the output', () => {
    const { logger, logs } = createTestLogger();

    logger.info('hello world');

    expect(logs[0].msg).toBe('hello world');
  });

  it('includes a timestamp in the log output', () => {
    const { logger, logs } = createTestLogger();

    logger.info('with timestamp');

    expect(logs[0].time).toBeDefined();
    expect(typeof logs[0].time).toBe('number');
  });

  it('redacts req.headers.authorization to [REDACTED]', () => {
    const { logger, logs } = createTestLogger();

    logger.info(
      { req: { headers: { authorization: 'Bearer super-secret-token' } } },
      'request log',
    );

    expect(logs[0].req.headers.authorization).toBe('[REDACTED]');
  });

  it('does not leak the actual authorization header value', () => {
    const { logger, logs } = createTestLogger();

    logger.info(
      { req: { headers: { authorization: 'Bearer super-secret-token' } } },
      'request log',
    );

    expect(JSON.stringify(logs[0])).not.toContain('super-secret-token');
  });

  it('redacts req.headers.cookie to [REDACTED]', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ req: { headers: { cookie: 'session=abc123; userId=42' } } }, 'request log');

    expect(logs[0].req.headers.cookie).toBe('[REDACTED]');
  });

  it('redacts a password field on a nested object', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ user: { password: 'plaintext-password' } }, 'user log');

    expect(logs[0].user.password).toBe('[REDACTED]');
  });

  it('does not leak the actual password value', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ user: { password: 'plaintext-password' } }, 'user log');

    expect(JSON.stringify(logs[0])).not.toContain('plaintext-password');
  });

  it('redacts a token field on a nested object', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ session: { token: 'jwt.payload.signature' } }, 'session log');

    expect(logs[0].session.token).toBe('[REDACTED]');
  });

  it('redacts a refreshToken field on a nested object', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ auth: { refreshToken: 'refresh-secret' } }, 'auth log');

    expect(logs[0].auth.refreshToken).toBe('[REDACTED]');
  });

  it('does not redact non-sensitive fields', () => {
    const { logger, logs } = createTestLogger();

    logger.info({ user: { id: 1, email: 'alice@example.com' } }, 'user log');

    expect(logs[0].user.id).toBe(1);
    expect(logs[0].user.email).toBe('alice@example.com');
  });
});
