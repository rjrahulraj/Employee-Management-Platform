import pino from 'pino';
import config from '../config/index.js';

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
      '*.password',
      '*.token',
      '*.refreshToken',
    ],
    censor: '[REDACTED]',
  },
});

export default logger;
