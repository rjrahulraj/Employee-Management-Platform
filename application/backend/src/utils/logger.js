import pino from 'pino';
import config from '../config/index.js';

const SECRET_FIELDS = ['password', 'passwordHash', 'token', 'accessToken', 'refreshToken'];

/**
 * Application logger. JSON output suitable for CloudWatch.
 * Redacts sensitive headers and common secret fields.
 */
const logger = pino({
  level: config.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["set-cookie"]',
      // pino-http logs response headers, and Set-Cookie carries the raw tokens.
      'res.headers["set-cookie"]',
      // A "*" stands for exactly one level, so top-level fields are listed as well.
      ...SECRET_FIELDS,
      ...SECRET_FIELDS.map((field) => `*.${field}`),
    ],
    censor: '[REDACTED]',
  },
});

export default logger;
