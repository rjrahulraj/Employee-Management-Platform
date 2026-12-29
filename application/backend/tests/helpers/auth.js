import express, { Router } from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { prisma } from './db.js';
import config from '../../src/config/index.js';
import { signAccessToken } from '../../src/utils/token.js';
import { issueRefreshToken } from '../../src/services/refreshToken.service.js';
import { authenticate } from '../../src/middleware/authenticate.js';
import { authorizeRoles } from '../../src/middleware/authorizeRoles.js';
import { csrfProtection } from '../../src/middleware/csrfProtection.js';
import { notFound } from '../../src/middleware/notFound.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';

/**
 * Test helpers for Feature 03 (Authentication and Authorization Foundation).
 *
 * Provides:
 *  - createUser(): synthetic User fixtures for integration tests.
 *  - sessionCookies(): a signed access-token + persisted refresh-token pair
 *    for a user, as later features (04+) and this feature's own middleware
 *    tests need to simulate an authenticated session without going through
 *    HTTP login endpoints (which are out of scope here, see Feature 04).
 *  - CSRF_HEADER: the custom header csrfProtection requires on unsafe methods.
 *  - createTestApp(): builds a minimal Express app (never used in production)
 *    that wires cookie-parser and this feature's middleware so tests can
 *    exercise them through real HTTP requests without touching the
 *    production route tree in src/routes/index.js.
 */

let userCounter = 0;

/**
 * Creates a synthetic User row for tests. Never uses real personal data.
 * passwordHash is a syntactically valid bcrypt hash; password hashing
 * helpers themselves are out of scope for this feature (Feature 04/05).
 */
export async function createUser(overrides = {}) {
  userCounter += 1;
  const ts = `${Date.now()}${userCounter}${Math.floor(Math.random() * 1000)}`;
  const data = {
    name: 'Test User',
    email: `auth-test-user-${ts}@example.com`,
    passwordHash: await bcrypt.hash('Synthetic-Test-Pass-1!', 4),
    role: 'HR',
    status: 'ACTIVE',
    ...overrides,
  };
  return prisma.user.create({ data });
}

/**
 * Issues a valid access token and a persisted refresh token for the given
 * user, mirroring what a real login (Feature 04) would set as cookies.
 * Returns both the raw cookie header string (ready for supertest's
 * `.set('Cookie', ...)`) and the individual raw values for tests that need
 * to tamper with or otherwise manipulate a single token.
 */
export async function sessionCookies(user) {
  const accessToken = await signAccessToken({ sub: user.id });
  const { rawToken: refreshToken, expiresAt, familyId } = await issueRefreshToken(user.id);

  const header = `${config.ACCESS_COOKIE_NAME}=${accessToken}; ${config.REFRESH_COOKIE_NAME}=${refreshToken}`;

  return { header, accessToken, refreshToken, expiresAt, familyId };
}

/** Builds a Cookie header containing only the access-token cookie. */
export function accessCookieHeader(accessToken) {
  return `${config.ACCESS_COOKIE_NAME}=${accessToken}`;
}

/** Builds a Cookie header containing only the refresh-token cookie. */
export function refreshCookieHeader(refreshToken) {
  return `${config.REFRESH_COOKIE_NAME}=${refreshToken}`;
}

/**
 * The custom header csrfProtection requires on every unsafe-method request,
 * per spec section 8. Later features (and the real frontend) must send this
 * alongside `credentials: include`.
 */
export const CSRF_HEADER = { 'X-Requested-With': 'XMLHttpRequest' };

/**
 * Builds a minimal, test-only Express app wiring cookie-parser and this
 * feature's middleware under the real `/api/v1` prefix, so integration
 * tests can exercise authenticate/authorizeRoles/csrfProtection through
 * genuine HTTP requests. This app is never shipped; production routing
 * lives in src/app.js and src/routes/index.js.
 *
 * @param {object} options
 * @param {boolean} [options.withCsrf] - mount csrfProtection first, as the real app will.
 * @param {boolean} [options.withAuth] - mount authenticate before the route handlers.
 * @param {string[]} [options.roles] - if given, also mount authorizeRoles(...roles).
 */
export function createTestApp({ withCsrf = false, withAuth = false, roles = null } = {}) {
  const app = express();
  app.use(cookieParser());
  app.use(express.json());

  const router = Router();
  if (withCsrf) {
    router.use(csrfProtection);
  }

  const guards = [];
  if (withAuth) guards.push(authenticate);
  if (roles) guards.push(authorizeRoles(...roles));

  router.get('/whoami', ...guards, (req, res) => {
    res.json({ success: true, message: 'ok', data: { user: req.user ?? null } });
  });
  router.post('/echo', ...guards, (req, res) => {
    res.status(201).json({ success: true, message: 'ok', data: req.body ?? null });
  });
  router.put('/echo', ...guards, (req, res) => {
    res.json({ success: true, message: 'ok', data: null });
  });
  router.patch('/echo', ...guards, (req, res) => {
    res.json({ success: true, message: 'ok', data: null });
  });
  router.delete('/echo', ...guards, (req, res) => {
    res.json({ success: true, message: 'ok', data: null });
  });

  app.use('/api/v1', router);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
