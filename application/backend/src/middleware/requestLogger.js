import pinoHttp from 'pino-http';
import logger from '../utils/logger.js';

// Query parameters whose values are personal data (search matches on email).
const SENSITIVE_PARAMS = new Set(['search']);

function isSensitiveParam(rawKey) {
  let key = rawKey;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    // Malformed encoding: the query parser keeps such a key as written, too.
  }
  // The query parser also reads "search[]" and "[search]" as "search".
  const name = key.split(/[[\]]/).find(Boolean);
  return SENSITIVE_PARAMS.has(name?.toLowerCase());
}

// Works on the raw string, not a parsed query, so that everything else in the
// URL is logged exactly as received.
function redactUrl(url) {
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;

  const query = url
    .slice(queryStart + 1)
    .split('&')
    .map((pair) => {
      const separator = pair.indexOf('=');
      const key = pair.slice(0, separator);
      return separator !== -1 && isSensitiveParam(key) ? `${key}=[Redacted]` : pair;
    })
    .join('&');

  return `${url.slice(0, queryStart + 1)}${query}`;
}

/**
 * HTTP request logger using pino-http.
 * Uses the request ID set by requestId middleware.
 * Does not log request bodies (sensitive data risk) and redacts sensitive
 * query values.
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
        url: redactUrl(req.url),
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
