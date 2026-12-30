import prisma from '../config/prisma.js';
import { createConflictError, createNotFoundError } from '../utils/AppError.js';
import { hashPassword } from '../utils/password.js';
import { revokeActiveTokens, withUserSessionLock } from './refreshToken.service.js';

/**
 * User-management business rules (Feature 05). Duplicate emails are left to the
 * unique constraint, which also covers concurrent requests; the central error
 * handler turns that violation into 409.
 */

// The only columns ever read for a response, so passwordHash cannot leak.
const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
};

// The API exposes the status column as a boolean.
function toPublicUser({ status, ...user }) {
  return { ...user, isActive: status === 'ACTIVE' };
}

function userNotFound() {
  return createNotFoundError('User not found');
}

// Prisma passes "contains" text into LIKE unescaped, so wildcards are escaped here.
function escapeLikePattern(term) {
  return term.replace(/[\\%_]/g, '\\$&');
}

/**
 * Serializes every role and status change until the transaction ends. Without
 * it, two administrators could each see the other as still active and remove
 * each other at the same time.
 *
 * Taken after the target's session lock and before any row lock. Its holder
 * never waits for another session lock, so the two cannot deadlock.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
async function lockAdminChanges(tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('users:admin-changes', 0))`;
}

/**
 * Applies changes to a user in one transaction, together with the revocation of
 * the user's refresh sessions when the role changes or the account is
 * deactivated. Values equal to the current ones are ignored.
 *
 * @param {string} userId
 * @param {{ name?: string, email?: string, role?: string, status?: string }} requested
 */
async function applyUserChanges(userId, requested) {
  const user = await withUserSessionLock(userId, async (tx) => {
    const affectsAccess = 'role' in requested || 'status' in requested;
    if (affectsAccess) {
      await lockAdminChanges(tx);
    }

    // Read after the locks, so the rules below see every earlier change.
    const current = await tx.user.findUnique({
      where: { id: userId },
      select: PUBLIC_USER_SELECT,
    });
    if (!current) {
      throw userNotFound();
    }

    const changes = Object.fromEntries(
      Object.entries(requested).filter(([field, value]) => current[field] !== value),
    );
    // A no-op must not touch updatedAt or sign the user out.
    if (Object.keys(changes).length === 0) {
      return current;
    }

    const revokesSessions = 'role' in changes || changes.status === 'INACTIVE';
    const wasActiveAdmin = current.role === 'ADMIN' && current.status === 'ACTIVE';

    // For an active admin, either kind of change above removes it from the active admins.
    if (wasActiveAdmin && revokesSessions) {
      const otherActiveAdmins = await tx.user.count({
        where: { id: { not: userId }, role: 'ADMIN', status: 'ACTIVE' },
      });
      if (otherActiveAdmins === 0) {
        throw createConflictError('At least one active administrator is required');
      }
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: changes,
      select: PUBLIC_USER_SELECT,
    });

    if (revokesSessions) {
      await revokeActiveTokens(tx, { userId });
    }

    return updated;
  });

  return toPublicUser(user);
}

/**
 * Creates an active user.
 * @param {{ name: string, email: string, password: string, role: string }} input - already validated
 */
export async function createUser({ name, email, password, role }) {
  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { name, email, passwordHash, role },
    select: PUBLIC_USER_SELECT,
  });
  return toPublicUser(user);
}

/**
 * Lists users, newest first, optionally filtered by a partial email address.
 * @param {{ page: number, limit: number, search?: string }} query - already validated
 */
export async function listUsers({ page, limit, search }) {
  // Stored emails and the search term are both lower case, so this ignores case.
  const where = search ? { email: { contains: escapeLikePattern(search) } } : {};

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: PUBLIC_USER_SELECT,
      // The id breaks ties so that pages never overlap.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users: users.map(toPublicUser),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

/**
 * @param {string} userId
 * @throws {import('../utils/AppError.js').AppError} 404 when the user does not exist
 */
export async function getUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user) {
    throw userNotFound();
  }
  return toPublicUser(user);
}

/**
 * Updates name, email and/or role. A role change revokes the user's sessions.
 * @param {string} userId
 * @param {{ name?: string, email?: string, role?: string }} changes - already validated
 */
export function updateUser(userId, changes) {
  return applyUserChanges(userId, changes);
}

/**
 * Activates or deactivates an account. Deactivation revokes the user's sessions.
 * @param {string} userId
 * @param {boolean} isActive
 * @param {string} actorId - the administrator making the request
 * @throws {import('../utils/AppError.js').AppError} 409 on self-deactivation
 */
export async function setUserStatus(userId, isActive, actorId) {
  if (!isActive && userId === actorId) {
    throw createConflictError('You cannot deactivate your own account');
  }
  return applyUserChanges(userId, { status: isActive ? 'ACTIVE' : 'INACTIVE' });
}
