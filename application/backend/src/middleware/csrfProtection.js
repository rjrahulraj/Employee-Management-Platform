import config from '../config/index.js';
import { createForbiddenError } from '../utils/AppError.js';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE, SAFE_METHODS } from '../constants/auth.js';

/**
 * CSRF protection middleware (AC16, spec section 8).
 *
 * Safe methods (GET/HEAD/OPTIONS) always pass. Unsafe methods (POST, PUT,
 * PATCH, DELETE) require the custom `X-Requested-With: XMLHttpRequest`
 * header — plain cross-site forms cannot set custom headers, so this alone
 * defeats classic CSRF. If an `Origin` header is also present, it must
 * match the API's own origin or be an explicitly listed CORS origin.
 *
 * Mounted once for all of `/api/v1`, before any feature router.
 */
export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.includes(req.method)) {
    return next();
  }

  const headerValue = req.headers[CSRF_HEADER_NAME];
  if (!headerValue || headerValue.toLowerCase() !== CSRF_HEADER_VALUE.toLowerCase()) {
    return next(createForbiddenError());
  }

  const origin = req.headers.origin;
  if (!origin) {
    // No Origin header: non-browser client (e.g. server-to-server, curl).
    return next();
  }

  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  // Read CORS_ORIGINS live from the config module each call so test mocks
  // that override config after this module has loaded still take effect.
  if (origin === ownOrigin || config.CORS_ORIGINS.includes(origin)) {
    return next();
  }

  return next(createForbiddenError());
}
