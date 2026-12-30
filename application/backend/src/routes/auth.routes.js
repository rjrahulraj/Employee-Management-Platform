import { Router } from 'express';
import { login, refresh, logout, getMe } from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { loginSchema } from '../validators/auth.validator.js';
import config from '../config/index.js';

/**
 * Builds the /auth router. A factory so that every app instance gets its own
 * rate-limit counters. CSRF/Origin checks are applied by the parent router.
 */
export function createAuthRouter() {
  const router = Router();

  router.post(
    '/login',
    createAuthRateLimiter(config.LOGIN_RATE_LIMIT_MAX),
    validate({ body: loginSchema }),
    login,
  );
  router.post('/refresh', createAuthRateLimiter(config.REFRESH_RATE_LIMIT_MAX), refresh);
  router.post('/logout', logout);
  router.get('/me', authenticate, getMe);

  return router;
}
