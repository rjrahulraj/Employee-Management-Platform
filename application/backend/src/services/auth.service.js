import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import prisma from '../config/prisma.js';
import config from '../config/index.js';
import { createInvalidCredentialsError, createUnauthenticatedError } from '../utils/AppError.js';
import { verifyPassword } from '../utils/password.js';
import { signAccessToken } from '../utils/token.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../constants/audit.js';
import { recordAuditEvent } from './audit.service.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamilyByToken,
  withUserSessionLock,
} from './refreshToken.service.js';

/**
 * Authentication business rules (Feature 04). No HTTP concerns: cookies are
 * set and cleared by the controller.
 */

// bcrypt work from other logins delays this transaction's statements, so Prisma's
// defaults (2 s to start, 5 s to finish) fail valid logins during a burst.
const LOGIN_TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 15_000 };

let dummyHashPromise;

// Compared against when the email is unknown, so that response time does not
// reveal whether an account exists. Built once, on the first login.
function getDummyHash() {
  dummyHashPromise ??= bcrypt.hash(randomBytes(32).toString('base64url'), config.BCRYPT_ROUNDS);
  return dummyHashPromise;
}

/**
 * Records a failed login and rejects it. Nothing identifies the account, so the
 * record, like the response, is the same whatever the reason.
 */
async function rejectLogin() {
  await recordAuditEvent({
    action: AUDIT_ACTIONS.LOGIN_FAILED,
    entityType: AUDIT_ENTITY_TYPES.USER,
    outcome: 'FAILURE',
  });
  throw createInvalidCredentialsError();
}

/**
 * Verifies credentials and starts a new refresh-token family. Unknown email,
 * wrong password and inactive account fail identically.
 *
 * No session is issued unless its audit record is stored too.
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
    await rejectLogin();
  }

  const accessToken = await signAccessToken({ sub: user.id });

  // The account may have been deactivated or re-roled while bcrypt ran. Those
  // changes revoke sessions under this lock, so re-reading and issuing under it
  // orders this session after them. bcrypt stays outside to keep the lock short.
  const issued = await withUserSessionLock(
    user.id,
    async (tx) => {
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { id: true, email: true, role: true, status: true },
      });

      // Rejected after the transaction, so that the failure record is not rolled back.
      if (!current || current.status !== 'ACTIVE') {
        return null;
      }

      const session = await issueRefreshToken(current.id, { client: tx });
      await recordAuditEvent(
        {
          actorId: current.id,
          action: AUDIT_ACTIONS.LOGIN_SUCCESS,
          entityType: AUDIT_ENTITY_TYPES.USER,
          entityId: current.id,
        },
        tx,
      );
      return { current, session };
    },
    LOGIN_TRANSACTION_LIMITS,
  );

  if (!issued) {
    await rejectLogin();
  }
  const { current, session } = issued;

  return {
    user: { id: current.id, email: current.email, role: current.role },
    tokens: {
      accessToken,
      refreshToken: session.rawToken,
      refreshExpiresAt: session.expiresAt,
    },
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
  if (!rawToken) return;

  // Audited after the revocation has committed: a failing audit write must never
  // leave the session usable.
  const userId = await revokeFamilyByToken(rawToken);
  if (userId) {
    await recordAuditEvent({
      actorId: userId,
      action: AUDIT_ACTIONS.LOGOUT,
      entityType: AUDIT_ENTITY_TYPES.USER,
      entityId: userId,
    });
  }
}
