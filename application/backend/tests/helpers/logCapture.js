import { Writable } from 'stream';
import pino from 'pino';

/**
 * Creates a writable stream that collects parsed pino JSON log entries.
 * Used by logger unit tests to verify structured output and redaction.
 */
export function createLogCapture() {
  const logs = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      try {
        logs.push(JSON.parse(chunk.toString().trim()));
      } catch {
        /* ignore non-JSON preamble */
      }
      cb();
    },
  });
  return { logs, stream };
}

/**
 * Creates a pino logger instance with the same redact configuration as
 * src/utils/logger.js, but wired to an in-memory capture stream instead of
 * stdout. The level is set to 'trace' so all log calls are captured.
 */
export function createTestLogger() {
  const { logs, stream } = createLogCapture();
  const logger = pino(
    {
      level: 'trace',
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["set-cookie"]',
          '*.password',
          '*.token',
          '*.refreshToken',
        ],
        censor: '[REDACTED]',
      },
    },
    stream,
  );
  return { logger, logs };
}
