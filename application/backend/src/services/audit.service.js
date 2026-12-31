import prisma from '../config/prisma.js';
import { AuditWriteError } from '../utils/AuditWriteError.js';
import { AUDIT_CHANGED_FIELDS, AUDIT_TRANSITION_KEYS } from '../constants/audit.js';

/**
 * The audit trail (Feature 10). Records are append-only: this module offers no
 * way to change or delete them.
 */

const PUBLIC_AUDIT_SELECT = {
  id: true,
  userId: true,
  action: true,
  entityType: true,
  entityId: true,
  outcome: true,
  metadata: true,
  createdAt: true,
};

/**
 * Rebuilds metadata from the allowlist, so that nothing a caller passes by
 * mistake (credentials, personal data, request bodies) can be stored.
 * @returns {object|undefined} undefined, stored as NULL, when nothing is left
 */
function sanitizeMetadata(metadata) {
  const safe = {};

  if (Array.isArray(metadata?.changedFields)) {
    const changedFields = metadata.changedFields.filter((field) =>
      AUDIT_CHANGED_FIELDS.includes(field),
    );
    if (changedFields.length > 0) safe.changedFields = changedFields;
  }

  for (const key of AUDIT_TRANSITION_KEYS) {
    const { from, to } = metadata?.[key] ?? {};
    if (typeof from === 'string' && typeof to === 'string') safe[key] = { from, to };
  }

  return Object.keys(safe).length > 0 ? safe : undefined;
}

/**
 * Names of the requested fields whose value differs from the current one.
 * @param {object} current - stored values, in the same form as the requested ones
 * @param {object} requested - already validated input
 * @returns {string[]}
 */
export function changedFieldsBetween(current, requested) {
  return Object.keys(requested).filter(
    (field) => requested[field] !== undefined && requested[field] !== current[field],
  );
}

/**
 * Persists one audit event.
 *
 * Pass the transaction of a business change as client, so that the change and its
 * record commit or roll back together.
 *
 * @param {{ actorId?: string|null, action: string, entityType: string, entityId?: string|null,
 *   outcome?: 'SUCCESS'|'FAILURE', metadata?: { changedFields?: string[],
 *   role?: { from: string, to: string }, departmentId?: { from: string, to: string } }|null }} event
 * @param {import('@prisma/client').Prisma.TransactionClient} [client]
 * @throws {AuditWriteError} when the record cannot be stored; never swallowed
 */
export async function recordAuditEvent(
  { actorId = null, action, entityType, entityId = null, outcome = 'SUCCESS', metadata },
  client = prisma,
) {
  const data = {
    userId: actorId,
    action: action.trim().toUpperCase(),
    entityType: entityType.trim().toUpperCase(),
    entityId,
    outcome,
    metadata: sanitizeMetadata(metadata),
  };

  try {
    await client.auditLog.create({ data });
  } catch (err) {
    throw new AuditWriteError(err, { ...data, actorId: data.userId });
  }
}

/**
 * Lists audit events matching every given filter, newest first.
 * @param {{ page: number, limit: number, actorId?: string, action?: string,
 *   entityType?: string, entityId?: string, outcome?: 'SUCCESS'|'FAILURE',
 *   from?: string, to?: string }} query - already validated; from and to are
 *   inclusive UTC days
 */
export async function listAuditLogs(query) {
  const { page, limit, actorId, action, entityType, entityId, outcome, from, to } = query;

  // Shared by the page and the total. Prisma ignores conditions that are undefined.
  const where = {
    userId: actorId,
    action,
    entityType,
    entityId,
    outcome,
    createdAt: {
      gte: from && new Date(`${from}T00:00:00.000Z`),
      // The column holds milliseconds, so this is the last instant of the day.
      lte: to && new Date(`${to}T23:59:59.999Z`),
    },
  };

  const [logs, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select: PUBLIC_AUDIT_SELECT,
      // The id breaks ties so that pages never overlap.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    logs: logs.map(({ id, userId, ...log }) => ({ id, actorId: userId, ...log })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
