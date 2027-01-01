import { z } from 'zod';
import config from '../config/index.js';
import prisma from '../config/prisma.js';
import { verifyAccessToken } from '../utils/token.js';
import { createUnauthenticatedError } from '../utils/AppError.js';

const userIdSchema = z.string().uuid();

/**
 * Authentication middleware (AC12-AC14, AC17).
 *
 * Reads the access token from the configured cookie only — the
 * `Authorization` header is never consulted. Verifies the JWT (signature,
 * algorithm, issuer, audience, expiry) and loads the current user fresh
 * from the DB so role and status changes apply immediately, without
 * re-login. Every failure reason (missing/malformed/tampered/expired
 * cookie, unknown user, inactive user) produces the identical 401
 * response — no hint about which check failed. A failed user lookup is not
 * an authentication failure and is passed on as a server error.
 */
export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[config.ACCESS_COOKIE_NAME];
    if (!token) {
      throw createUnauthenticatedError();
    }

    let payload;
    try {
      payload = await verifyAccessToken(token);
    } catch {
      throw createUnauthenticatedError();
    }

    // Anything but a UUID cannot name a user, and would make the query itself fail.
    if (!userIdSchema.safeParse(payload.sub).success) {
      throw createUnauthenticatedError();
    }

    // Deliberately outside the catch above: a database failure is a server fault to be
    // logged by the error handler, not an expired session.
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, role: true, status: true },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw createUnauthenticatedError();
    }

    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    return next();
  } catch (err) {
    return next(err);
  }
}
