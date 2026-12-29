import { randomUUID } from 'crypto';
import prisma from '../config/prisma.js';
import config from '../config/index.js';
import { createUnauthenticatedError } from '../utils/AppError.js';
import { generateRefreshToken, hashRefreshToken } from '../utils/token.js';

/**
 * Refresh-token store: issue, rotate (with reuse detection), revoke and
 * clean up refresh tokens (FR3, spec section 8/9).
 *
 * No HTTP concerns live here; cookies are set by callers (Feature 04) using
 * src/utils/cookie.js. Raw tokens are never logged or persisted — only
 * their SHA-256 hash is stored.
 */

/** Internal sentinel: signals that a concurrent rotation already claimed the token. */
class RaceLostError extends Error {}

function refreshTtlExpiresAt() {
  return new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Issues a new refresh token row and returns its raw value.
 * @param {string} userId
 * @param {{ familyId?: string, expiresAt?: Date }} [options]
 * @returns {Promise<{ rawToken: string, expiresAt: Date, familyId: string }>}
 */
export async function issueRefreshToken(userId, { familyId, expiresAt } = {}) {
  const rawToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawToken);
  const resolvedFamilyId = familyId ?? randomUUID();
  const resolvedExpiresAt = expiresAt ?? refreshTtlExpiresAt();

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      familyId: resolvedFamilyId,
      expiresAt: resolvedExpiresAt,
    },
  });

  return { rawToken, expiresAt: resolvedExpiresAt, familyId: resolvedFamilyId };
}

/**
 * Revokes every active (non-revoked) token sharing the given familyId.
 * Runs outside any caller transaction so it always commits.
 * @param {string} familyId
 */
async function revokeFamily(familyId) {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Rotates a refresh token: atomically claims it, issues a same-family
 * successor that inherits the parent's expiresAt, and returns the fresh
 * user (without passwordHash). Detects reuse of an already-rotated or
 * revoked token and, in that case, revokes the entire family before
 * rejecting.
 *
 * @param {string} rawToken
 * @returns {Promise<{ rawToken: string, expiresAt: Date, familyId: string, user: object }>}
 */
export async function rotateRefreshToken(rawToken) {
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();

  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!existing) {
    throw createUnauthenticatedError();
  }

  if (existing.expiresAt <= now) {
    throw createUnauthenticatedError();
  }

  // Reuse of an already-revoked/rotated token: revoke the whole family
  // (committed, not rolled back) then reject.
  if (existing.revokedAt !== null) {
    await revokeFamily(existing.familyId);
    throw createUnauthenticatedError();
  }

  const user = await prisma.user.findUnique({
    where: { id: existing.userId },
    select: { id: true, name: true, email: true, role: true, status: true },
  });

  if (!user || user.status !== 'ACTIVE') {
    await revokeFamily(existing.familyId);
    throw createUnauthenticatedError();
  }

  let successorRawToken;
  let successorExpiresAt;

  try {
    await prisma.$transaction(async (tx) => {
      // Atomically claim the token: only succeeds if it is still active and
      // unexpired at the moment of the update (handles concurrent rotation).
      const claim = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });

      if (claim.count !== 1) {
        // Lost the race to another concurrent rotation of the same token;
        // roll back and signal the caller to revoke the family.
        throw new RaceLostError();
      }

      successorRawToken = generateRefreshToken();
      successorExpiresAt = existing.expiresAt;
      const successorHash = hashRefreshToken(successorRawToken);

      const successor = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: successorHash,
          familyId: existing.familyId,
          expiresAt: successorExpiresAt,
        },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedById: successor.id },
      });
    });
  } catch (err) {
    if (err instanceof RaceLostError) {
      // Per spec: losing a concurrent claim revokes the whole family (not
      // just this token), accepting a forced re-login on a rare two-tab race.
      await revokeFamily(existing.familyId);
      throw createUnauthenticatedError();
    }
    throw err;
  }

  return {
    rawToken: successorRawToken,
    expiresAt: successorExpiresAt,
    familyId: existing.familyId,
    user,
  };
}

/**
 * Revokes every active token sharing the family of the given raw token.
 * Idempotent and silent for an unknown token.
 * @param {string} rawToken
 */
export async function revokeFamilyByToken(rawToken) {
  const tokenHash = hashRefreshToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!existing) {
    return;
  }
  await revokeFamily(existing.familyId);
}

/**
 * Revokes all active refresh tokens belonging to a user, across every
 * family. Used by later specs on deactivation, role change and password
 * change.
 * @param {string} userId
 */
export async function revokeAllUserTokens(userId) {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Hard-deletes refresh-token rows that expired before the given cutoff.
 * For a future scheduled cleanup job; scheduling itself is out of scope.
 * @param {Date} cutoff
 */
export async function deleteExpiredTokens(cutoff) {
  await prisma.refreshToken.deleteMany({
    where: { expiresAt: { lt: cutoff } },
  });
}
