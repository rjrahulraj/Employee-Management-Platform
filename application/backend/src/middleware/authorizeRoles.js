import { createUnauthenticatedError, createForbiddenError } from '../utils/AppError.js';
import { ROLES } from '../constants/roles.js';

/**
 * Role-authorization middleware factory (AC15, fail closed).
 *
 * Validates its arguments synchronously at call time (i.e. at route
 * definition time): calling it with no roles, or with any value that is
 * not a valid `Role` enum member, throws immediately rather than silently
 * allowing everything through.
 *
 * @param {...string} roles - allowed roles (must be non-empty, valid Role values)
 * @returns {import('express').RequestHandler}
 */
export function authorizeRoles(...roles) {
  if (roles.length === 0) {
    throw new Error('authorizeRoles requires at least one role');
  }

  const unknown = roles.filter((role) => !ROLES.includes(role));
  if (unknown.length > 0) {
    throw new Error(`authorizeRoles received unknown role(s): ${unknown.join(', ')}`);
  }

  return function authorizeRolesMiddleware(req, res, next) {
    if (!req.user) {
      return next(createUnauthenticatedError());
    }

    if (!roles.includes(req.user.role)) {
      // Generic message: never reveal which roles were required.
      return next(createForbiddenError());
    }

    return next();
  };
}
