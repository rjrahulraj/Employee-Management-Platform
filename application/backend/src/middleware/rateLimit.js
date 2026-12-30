import { rateLimit } from 'express-rate-limit';
import config from '../config/index.js';
import { createRateLimitError } from '../utils/AppError.js';

/**
 * Builds a per-IP limiter for an authentication endpoint. Each call has its
 * own in-memory counters, so they are not shared between server instances.
 * @param {number} limit - requests allowed per window
 */
export function createAuthRateLimiter(limit) {
  return rateLimit({
    windowMs: config.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Route through the central handler to keep the standard error shape.
    handler: (_req, _res, next) => next(createRateLimitError()),
  });
}
