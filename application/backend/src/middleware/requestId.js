import { randomUUID } from 'crypto';

/** Accept inbound X-Request-Id only if it is a safe UUID/alphanumeric-dash string (8–64 chars). */
const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;

/**
 * Assigns a request ID to req.requestId and echoes it in X-Request-Id response header.
 * Accepts the inbound header value only when it matches the safe pattern.
 */
export function requestId(req, res, next) {
  const inbound = req.headers['x-request-id'];
  const id = inbound && SAFE_REQUEST_ID_RE.test(inbound) ? inbound : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
