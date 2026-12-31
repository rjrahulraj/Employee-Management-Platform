import { randomUUID } from 'crypto';
import prisma from '../config/prisma.js';
import config from '../config/index.js';
import { createUnauthenticatedError } from '../utils/AppError.js';
import { generateRefreshToken, hashRefreshToken } from '../utils/token.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../constants/audit.js';
import { recordAuditEvent } from './audit.service.js';

/**
 * Refresh-token store: issue, rotate (with reuse detection), revoke and
 * clean up refresh tokens (FR3, spec section 8/9).
 *
 * No HTTP concerns live here; cookies are set by callers (Feature 04) using
 * src/utils/cookie.js. Raw tokens are never logged or persisted — only
 * their SHA-256 hash is stored.
 */

function refreshTtlExpiresAt() {
  return new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Issues a new refresh token row and returns its raw value.
 * @param {string} userId
 * @param {{ familyId?: string, expiresAt?: Date,
 *   client?: import('@prisma/client').Prisma.TransactionClient }} [options]
 *   Pass the transaction as client when the insert must happen under the
 *   session lock it holds.
 * @returns {Promise<{ rawToken: string, expiresAt: Date, familyId: string }>}
 */
export async function issueRefreshToken(userId, { familyId, expiresAt, client = prisma } = {}) {
  const rawToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawToken);
  const resolvedFamilyId = familyId ?? randomUUID();
  const resolvedExpiresAt = expiresAt ?? refreshTtlExpiresAt();

  await client.refreshToken.create({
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
 * Runs work in a transaction that holds the user's session lock.
 *
 * Rotation and revocation must not overlap: under READ COMMITTED a revoking
 * UPDATE cannot see the successor inserted by a rotation that has not yet
 * committed, so that successor would stay active. The lock is per user rather
 * than per family because revokeAllUserTokens spans families, including ones
 * it could not list in advance. A transaction takes at most one session lock,
 * and takes it before any row lock, so these paths cannot deadlock. Work that
 * needs a further advisory lock (user.service.js) must take it after this one
 * and before any row lock.
 *
 * @param {string} userId
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<any>} work
 * @param {{ maxWait?: number, timeout?: number }} [options] - Prisma transaction
 *   limits in milliseconds, for callers that cannot live with the defaults.
 */
export function withUserSessionLock(userId, work, options = {}) {
  return prisma.$transaction(
    async (tx) => {
      // The uuid cast normalizes letter case so every caller gets the same key.
      // The lock is released automatically on commit or rollback.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}::uuid::text, 0))`;
      return work(tx);
    },
    // Statements after the lock must see what the previous holder committed.
    { ...options, isolationLevel: 'ReadCommitted' },
  );
}

/**
 * Revokes the still-active tokens matching the filter. Requires the session
 * lock of the user who owns them.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {import('@prisma/client').Prisma.RefreshTokenWhereInput} where
 */
export async function revokeActiveTokens(tx, where) {
  await tx.refreshToken.updateMany({
    where: { ...where, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Revokes every active token in a family, in its own transaction so that it
 * commits even when the caller goes on to reject the request.
 * @param {{ userId: string, familyId: string }} token - any token of the family
 */
async function revokeFamily({ userId, familyId }) {
  await withUserSessionLock(userId, (tx) => revokeActiveTokens(tx, { familyId }));
}

/**
 * Records that an already-rotated token was presented again. The presenter may be
 * a thief, so there is no actor; the entity is the token's owner. Call only after
 * the family revocation has committed, so that a failing write cannot undo it.
 * @param {string} userId
 */
function recordTokenReuse(userId) {
  return recordAuditEvent({
    action: AUDIT_ACTIONS.REFRESH_TOKEN_REUSE,
    entityType: AUDIT_ENTITY_TYPES.USER,
    entityId: userId,
    outcome: 'FAILURE',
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
    await revokeFamily(existing);
    // A token revoked by logout or deactivation was never rotated: not a reuse.
    if (existing.replacedById !== null) {
      await recordTokenReuse(existing.userId);
    }
    throw createUnauthenticatedError();
  }

  const user = await prisma.user.findUnique({
    where: { id: existing.userId },
    select: { id: true, name: true, email: true, role: true, status: true },
  });

  if (!user || user.status !== 'ACTIVE') {
    await revokeFamily(existing);
    throw createUnauthenticatedError();
  }

  const { successorRawToken, reused } = await withUserSessionLock(existing.userId, async (tx) => {
    // Atomically claim the token: only succeeds if it is still active and
    // unexpired at the moment of the update (handles concurrent rotation).
    const claim = await tx.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });

    if (claim.count !== 1) {
      // Per spec: losing a concurrent claim revokes the whole family (not
      // just this token), accepting a forced re-login on a rare two-tab race.
      // Returning instead of throwing lets the revocation commit.
      const latest = await tx.refreshToken.findUnique({
        where: { id: existing.id },
        select: { replacedById: true },
      });
      await revokeActiveTokens(tx, { familyId: existing.familyId });
      // Lost to a rotation (a reuse), or to a plain revocation (not one).
      return { reused: Boolean(latest?.replacedById) };
    }

    const nextRawToken = generateRefreshToken();
    const successor = await tx.refreshToken.create({
      data: {
        userId: existing.userId,
        tokenHash: hashRefreshToken(nextRawToken),
        familyId: existing.familyId,
        expiresAt: existing.expiresAt,
      },
    });

    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { replacedById: successor.id },
    });

    return { successorRawToken: nextRawToken };
  });

  if (!successorRawToken) {
    if (reused) {
      await recordTokenReuse(existing.userId);
    }
    throw createUnauthenticatedError();
  }

  return {
    rawToken: successorRawToken,
    expiresAt: existing.expiresAt,
    familyId: existing.familyId,
    user,
  };
}

/**
 * Revokes every active token sharing the family of the given raw token.
 * Idempotent and silent for an unknown token.
 * @param {string} rawToken
 * @returns {Promise<string|undefined>} the owner's id when a session that was
 *   still active (unrevoked and unexpired) has been ended by this call
 */
export async function revokeFamilyByToken(rawToken) {
  const tokenHash = hashRefreshToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!existing) {
    return undefined;
  }

  const { userId, familyId } = existing;
  return withUserSessionLock(userId, async (tx) => {
    // Counted under the lock, so only one of two simultaneous calls sees it.
    const active = await tx.refreshToken.count({
      where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    await revokeActiveTokens(tx, { familyId });
    return active > 0 ? userId : undefined;
  });
}

/**
 * Revokes all active refresh tokens belonging to a user, across every
 * family. Used by later specs on deactivation, role change and password
 * change.
 * @param {string} userId
 */
export async function revokeAllUserTokens(userId) {
  await withUserSessionLock(userId, (tx) => revokeActiveTokens(tx, { userId }));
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
