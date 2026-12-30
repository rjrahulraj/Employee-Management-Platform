import helmet from 'helmet';
import cors from 'cors';
import config from '../config/index.js';

/** Applies helmet security headers and disables X-Powered-By. */
export function securityHeaders() {
  return helmet();
}

/**
 * CORS middleware.
 * Allows only the origins listed in CORS_ORIGINS config.
 * Does not emit Allow-Origin header for unlisted origins.
 */
export function corsMiddleware() {
  return cors({
    origin(origin, callback) {
      // Same-origin requests (no Origin header) always pass
      if (!origin) return callback(null, true);
      if (config.CORS_ORIGINS.includes(origin)) return callback(null, true);
      // Return false → cors omits the Allow-Origin header; browser blocks the request
      callback(null, false);
    },
    credentials: config.CORS_CREDENTIALS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // X-Requested-With is required by csrfProtection on unsafe methods.
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Requested-With'],
    exposedHeaders: ['X-Request-Id'],
  });
}
