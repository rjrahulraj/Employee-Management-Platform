import config from '../config/index.js';
import prisma from '../config/prisma.js';
import { verifyAccessToken } from '../utils/token.js';
import { createUnauthenticatedError } from '../utils/AppError.js';

/**
 * Authentication middleware (AC12-AC14, AC17).
 *
 * Reads the access token from the configured cookie only — the
 * `Authorization` header is never consulted. Verifies the JWT (signature,
 * algorithm, issuer, audience, expiry) and loads the current user fresh
 * from the DB so role and status changes apply immediately, without
 * re-login. Every failure reason (missing/malformed/tampered/expired
 * cookie, unknown user, inactive user) produces the identical 401
 * response — no hint about which check failed.
 */
export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[config.ACCESS_COOKIE_NAME];
    if (!token) {
      throw createUnauthenticatedError();
    }

    let payload;
    let user;
    try {
      payload = await verifyAccessToken(token);
      user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, name: true, email: true, role: true, status: true },
      });
    } catch {
      throw createUnauthenticatedError();
    }

    if (!user || user.status !== 'ACTIVE') {
      throw createUnauthenticatedError();
    }

    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    return next();
  } catch (err) {
    return next(err);
  }
}
