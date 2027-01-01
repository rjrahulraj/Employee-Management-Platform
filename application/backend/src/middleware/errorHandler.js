import { randomUUID } from 'crypto';
import { AppError } from '../utils/AppError.js';
import { AuditWriteError } from '../utils/AuditWriteError.js';
import { isPrismaError, mapPrismaError } from '../utils/prismaErrors.js';
import { sendError } from '../utils/response.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';
import logger from '../utils/logger.js';
import config from '../config/index.js';

// Identifiers only: database messages can echo the values of the failed query.
function logDatabaseError(err, requestId) {
  logger.error(
    { requestId, errorName: err.name, errorCode: err.code ?? err.errorCode },
    'Database operation failed',
  );
}

// Request headers that the static file server refuses (If-Match, Range).
const STATIC_FILE_ERRORS = Object.freeze({
  [HTTP_STATUS.PRECONDITION_FAILED]: 'Request precondition failed',
  [HTTP_STATUS.RANGE_NOT_SATISFIABLE]: 'Requested range cannot be satisfied',
});

/**
 * Centralized error handler.
 *
 * Maps AppError → its own status/code, body-parser errors → 400/413/415,
 * static file errors → 412/416, undecodable path parameters → 400,
 * Prisma errors → safe mapped responses, everything else → 500 INTERNAL_ERROR.
 *
 * In production, 500 responses use a generic message, as do unmapped Prisma
 * errors in every environment; stack traces are never sent (logged only).
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  // Falls back to a freshly generated id when the requestId middleware isn't
  // mounted (e.g. minimal test-only apps), so every error response still
  // carries one (AC17).
  const requestId = req.requestId ?? randomUUID();

  // Malformed JSON body (body-parser / express.json)
  if (err.type === 'entity.parse.failed') {
    return sendError(res, {
      status: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid JSON in request body',
      requestId,
    });
  }

  // Body too large (body-parser / express.json)
  if (err.type === 'entity.too.large' || err.status === 413) {
    return sendError(res, {
      status: HTTP_STATUS.PAYLOAD_TOO_LARGE,
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: 'Request body exceeds the allowed size limit',
      requestId,
    });
  }

  // A failed audit write is a server fault, never the 503 or 4xx that its database
  // cause would map to below. Only identifiers are logged: database messages can
  // echo the values that were being written.
  if (err instanceof AuditWriteError) {
    logger.error(
      {
        requestId,
        ...err.event,
        errorName: err.cause?.name,
        errorCode: err.cause?.code,
      },
      'Audit log write failed',
    );
    return sendError(res, {
      status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
      requestId,
    });
  }

  // Known application errors
  if (err instanceof AppError) {
    return sendError(res, {
      status: err.status,
      code: err.code,
      message: err.message,
      details: err.details ?? undefined,
      requestId,
    });
  }

  // Other bodies the parser refuses (charset, Content-Encoding, corrupt
  // compressed data). `expose` marks client errors created by http-errors; the
  // parser's own message is not forwarded.
  if (err.expose === true && (err.status === 400 || err.status === 415)) {
    return sendError(res, {
      status: err.status,
      code: ERROR_CODES.VALIDATION_ERROR,
      message:
        err.status === HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE
          ? 'Unsupported request body charset or encoding'
          : 'Request body could not be read',
      requestId,
    });
  }

  if (err.expose === true && Object.hasOwn(STATIC_FILE_ERRORS, err.status)) {
    // The file server has already set the Content-Type of the requested asset.
    res.type('application/json');
    return sendError(res, {
      status: err.status,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: STATIC_FILE_ERRORS[err.status],
      requestId,
    });
  }

  // The router's error for a badly percent-encoded path parameter. Its message
  // quotes the input, so it is not forwarded.
  if (err instanceof URIError && err.status === HTTP_STATUS.BAD_REQUEST) {
    return sendError(res, {
      status: HTTP_STATUS.BAD_REQUEST,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid percent-encoding in the request path',
      requestId,
    });
  }

  // Prisma errors — map to safe, non-leaking responses
  const prismaError = mapPrismaError(err);
  if (prismaError) {
    // A server-side failure needs an operational trace; client mistakes do not.
    if (prismaError.status >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
      logDatabaseError(err, requestId);
    }
    return sendError(res, {
      status: prismaError.status,
      code: prismaError.code,
      message: prismaError.message,
      details: prismaError.details ?? undefined,
      requestId,
    });
  }

  // Unmapped database errors (e.g. an invalid query) quote the submitted values,
  // so neither the log nor the response may carry the message, in any environment.
  if (isPrismaError(err)) {
    logDatabaseError(err, requestId);
    return sendError(res, {
      status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
      requestId,
    });
  }

  // Unexpected errors — log full details, return generic response
  logger.error({ err, requestId }, 'Unexpected server error');

  const message =
    config.NODE_ENV === 'production'
      ? 'An unexpected error occurred'
      : (err.message ?? 'An unexpected error occurred');

  return sendError(res, {
    status: HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code: ERROR_CODES.INTERNAL_ERROR,
    message,
    requestId,
  });
}
