import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma.js';
import config from '../config/index.js';
import { createInvalidCredentialsError, createUnauthenticatedError } from '../utils/AppError.js';
import { verifyPassword } from '../utils/password.js';
import { signAccessToken } from '../utils/token.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamilyByToken,
} from './refreshToken.service.js';

/**
 * Authentication business rules (Feature 04). No HTTP concerns: cookies are
 * set and cleared by the controller.
 */

let dummyHashPromise;

// Compared against when the email is unknown, so that response time does not
// reveal whether an account exists. Built once, on the first login.
function getDummyHash() {
  dummyHashPromise ??= bcrypt.hash(randomBytes(32).toString('base64url'), config.BCRYPT_ROUNDS);
  return dummyHashPromise;
}

/**
 * Verifies credentials and starts a new refresh-token family. Unknown email,
 * wrong password and inactive account fail identically.
 * @param {{ email: string, password: string }} credentials - already validated
 */
export async function login({ email, password }) {
  // Awaited for every email, so building it on the first call delays known and
  // unknown accounts equally.
  const dummyHash = await getDummyHash();

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, status: true, passwordHash: true },
  });

  // Always compare before looking at existence or status (same timing for all).
  const passwordMatches = await verifyPassword(password, user?.passwordHash ?? dummyHash);

  if (!user || !passwordMatches || user.status !== 'ACTIVE') {
    throw createInvalidCredentialsError();
  }

  const accessToken = await signAccessToken({ sub: user.id });
  const { rawToken, expiresAt } = await issueRefreshToken(user.id);

  return {
    user: { id: user.id, email: user.email, role: user.role },
    tokens: { accessToken, refreshToken: rawToken, refreshExpiresAt: expiresAt },
  };
}

/**
 * Rotates the refresh token and signs a new access token.
 * @param {string|undefined} rawToken
 */
export async function refresh(rawToken) {
  if (!rawToken) {
    throw createUnauthenticatedError();
  }

  const rotated = await rotateRefreshToken(rawToken);
  const accessToken = await signAccessToken({ sub: rotated.user.id });

  return { accessToken, refreshToken: rotated.rawToken, refreshExpiresAt: rotated.expiresAt };
}

/**
 * Revokes the session the token belongs to. A missing or unknown token is not
 * an error because logout is idempotent.
 * @param {string|undefined} rawToken
 */
export async function logout(rawToken) {
  if (rawToken) {
    await revokeFamilyByToken(rawToken);
  }
}
