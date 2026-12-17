import { AppError } from '../utils/AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/** Catch-all 404 handler for unknown routes. */
export function notFound(req, _res, next) {
  next(
    new AppError(
      HTTP_STATUS.NOT_FOUND,
      ERROR_CODES.NOT_FOUND,
      'The requested resource was not found',
    ),
  );
}
