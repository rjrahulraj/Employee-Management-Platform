import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/**
 * Application-level error with HTTP status and a machine-readable code.
 * Thrown by controllers/services; caught by the centralized error handler.
 */
export class AppError extends Error {
  /**
   * @param {number} status - HTTP status code
   * @param {string} code - machine-readable error code from ERROR_CODES
   * @param {string} message - human-readable message
   * @param {Array<{field:string, message:string}>|null} details - validation details
   */
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    // Maintain proper stack trace in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }
}

// Factory helpers for each error code
export const createValidationError = (message, details) =>
  new AppError(HTTP_STATUS.BAD_REQUEST, ERROR_CODES.VALIDATION_ERROR, message, details);

export const createNotFoundError = (message = 'The requested resource was not found') =>
  new AppError(HTTP_STATUS.NOT_FOUND, ERROR_CODES.NOT_FOUND, message);

export const createConflictError = (message) =>
  new AppError(HTTP_STATUS.CONFLICT, ERROR_CODES.CONFLICT, message);

export const createUnauthenticatedError = (message = 'Authentication required') =>
  new AppError(HTTP_STATUS.UNAUTHORIZED, ERROR_CODES.UNAUTHENTICATED, message);

export const createForbiddenError = (message = 'Access denied') =>
  new AppError(HTTP_STATUS.FORBIDDEN, ERROR_CODES.FORBIDDEN, message);

// One fixed message so login failures cannot reveal whether an account exists.
export const createInvalidCredentialsError = () =>
  new AppError(
    HTTP_STATUS.UNAUTHORIZED,
    ERROR_CODES.INVALID_CREDENTIALS,
    'Invalid email or password',
  );

export const createRateLimitError = (message = 'Too many requests, please try again later') =>
  new AppError(HTTP_STATUS.TOO_MANY_REQUESTS, ERROR_CODES.RATE_LIMIT_EXCEEDED, message);
