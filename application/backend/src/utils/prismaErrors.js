import { Prisma } from '@prisma/client';
import { AppError } from './AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/**
 * Maps a Prisma error to an AppError with a safe, non-leaking response.
 * Raw Prisma messages, SQL, and meta are never returned to clients.
 *
 * Returns null if the error is not a recognised Prisma error (caller handles it).
 *
 * @param {unknown} err
 * @returns {AppError|null}
 */
export function mapPrismaError(err) {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case 'P2002': {
        // Unique constraint violation — list field names only, never values
        const fields = Array.isArray(err.meta?.target) ? err.meta.target : [];
        return new AppError(
          HTTP_STATUS.CONFLICT,
          ERROR_CODES.CONFLICT,
          'A record with the same value already exists',
          fields.length > 0
            ? fields.map((f) => ({ field: f, message: 'Value already in use' }))
            : undefined,
        );
      }
      case 'P2025':
        return new AppError(
          HTTP_STATUS.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
          'The requested resource was not found',
        );
      case 'P2003':
        return new AppError(
          HTTP_STATUS.CONFLICT,
          ERROR_CODES.CONFLICT,
          'Operation would violate a referential constraint',
        );
      case 'P2000':
      case 'P2006':
        return new AppError(
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          'One or more field values are invalid',
        );
      default:
        return null;
    }
  }

  // Connection and timeout errors arrive as PrismaClientInitializationError
  // with error codes P1001, P1002, P1008, P1017
  if (err instanceof Prisma.PrismaClientInitializationError) {
    return new AppError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      'Service is temporarily unavailable',
    );
  }

  if (
    err instanceof Prisma.PrismaClientRustPanicError ||
    err instanceof Prisma.PrismaClientUnknownRequestError
  ) {
    return new AppError(
      HTTP_STATUS.SERVICE_UNAVAILABLE,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      'Service is temporarily unavailable',
    );
  }

  return null;
}
