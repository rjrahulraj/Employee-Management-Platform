import pinoHttp from 'pino-http';
import logger from '../utils/logger.js';

/**
 * HTTP request logger using pino-http.
 * Uses the request ID set by requestId middleware.
 * Does not log request bodies (sensitive data risk).
 */
export const requestLogger = pinoHttp({
  logger,
  // Reuse the request ID assigned by the requestId middleware
  genReqId: (req) => req.requestId,
  // Suppress body logging
  serializers: {
    req(req) {
      return {
        id: req.id,
        method: req.method,
        url: req.url,
        remoteAddress: req.remoteAddress,
        remotePort: req.remotePort,
      };
    },
  },
  // Log 4xx at warn, 5xx at error, others at info
  customLogLevel(_req, res, err) {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
});
