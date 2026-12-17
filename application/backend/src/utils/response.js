/**
 * Sends a standard success response.
 * Shape: { success: true, message, data, meta? }
 */
export function sendSuccess(res, { message, data = null, meta, statusCode = 200 }) {
  const body = { success: true, message, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(statusCode).json(body);
}

/**
 * Sends a standard error response.
 * Shape: { success: false, message, error: { code, details?, requestId } }
 */
export function sendError(res, { status, message, code, details, requestId }) {
  const error = { code };
  if (details != null) error.details = details;
  if (requestId != null) error.requestId = requestId;
  return res.status(status).json({ success: false, message, error });
}
