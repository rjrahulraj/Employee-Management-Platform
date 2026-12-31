import prisma from '../config/prisma.js';
import { createConflictError, createNotFoundError } from '../utils/AppError.js';
import { hashPassword } from '../utils/password.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../constants/audit.js';
import { revokeActiveTokens, withUserSessionLock } from './refreshToken.service.js';
import { recordAuditEvent } from './audit.service.js';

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
 * Serializes user creations and every role, status and email change until the
 * transaction ends. Without it, two administrators could each see the other as
 * still active and remove each other at the same time.
 *
 * Email changes are included because they lock the user row against the
 * foreign-key check that another request's audit insert makes on its actor, so
 * two administrators changing each other's email would otherwise deadlock.
 *
 * Creations are included because they hold a new email while their audit insert
 * makes that check, so a creator whose own email is being changed to the same
 * address would otherwise deadlock with that change.
 *
 * Taken after the target's session lock (a creation has none) and before any row
 * lock or write. Its holder never waits for a session lock, so the two cannot
 * deadlock.
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 */
async function lockAdminChanges(tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('users:admin-changes', 0))`;
}

function recordUserEvent(tx, actorId, action, userId, metadata) {
  return recordAuditEvent(
    { actorId, action, entityType: AUDIT_ENTITY_TYPES.USER, entityId: userId, metadata },
    tx,
  );
}

/** Records the events of one applied change; role and status have their own. */
async function recordUserChanges(tx, actorId, current, changes) {
  const { role, status, ...profile } = changes;

  if (role !== undefined) {
    await recordUserEvent(tx, actorId, AUDIT_ACTIONS.USER_ROLE_UPDATED, current.id, {
      role: { from: current.role, to: role },
    });
  }
  if (Object.keys(profile).length > 0) {
    await recordUserEvent(tx, actorId, AUDIT_ACTIONS.USER_UPDATED, current.id, {
      changedFields: Object.keys(profile),
    });
  }
  if (status !== undefined) {
    const action =
      status === 'ACTIVE' ? AUDIT_ACTIONS.USER_ACTIVATED : AUDIT_ACTIONS.USER_DEACTIVATED;
    await recordUserEvent(tx, actorId, action, current.id);
  }
}

/**
 * Applies changes to a user in one transaction, together with their audit records
 * and the revocation of the user's refresh sessions when the role changes or the
 * account is deactivated. Values equal to the current ones are ignored.
 *
 * @param {string} userId
 * @param {{ name?: string, email?: string, role?: string, status?: string }} requested
 * @param {string} actorId - the administrator making the request
 */
async function applyUserChanges(userId, requested, actorId) {
  const user = await withUserSessionLock(userId, async (tx) => {
    if ('role' in requested || 'status' in requested || 'email' in requested) {
      await lockAdminChanges(tx);
    }

    // Not FOR UPDATE: that would block the foreign-key check of audit inserts naming
    // this user as actor, and two users renaming each other could then deadlock.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;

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

    await recordUserChanges(tx, actorId, current, changes);

    return updated;
  });

  return toPublicUser(user);
}

/**
 * Creates an active user.
 * @param {{ name: string, email: string, password: string, role: string }} input - already validated
 * @param {string} actorId - the administrator making the request
 */
export async function createUser({ name, email, password, role }, actorId) {
  // Outside the transaction: bcrypt is slow and would keep it open.
  const passwordHash = await hashPassword(password);
  const user = await prisma.$transaction(async (tx) => {
    await lockAdminChanges(tx);
    const created = await tx.user.create({
      data: { name, email, passwordHash, role },
      select: PUBLIC_USER_SELECT,
    });
    await recordUserEvent(tx, actorId, AUDIT_ACTIONS.USER_CREATED, created.id);
    return created;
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
 * @param {string} actorId - the administrator making the request
 */
export function updateUser(userId, changes, actorId) {
  return applyUserChanges(userId, changes, actorId);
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
  return applyUserChanges(userId, { status: isActive ? 'ACTIVE' : 'INACTIVE' }, actorId);
}
