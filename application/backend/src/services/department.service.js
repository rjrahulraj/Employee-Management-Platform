import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { createConflictError, createNotFoundError } from '../utils/AppError.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../constants/audit.js';
import { changedFieldsBetween, recordAuditEvent } from './audit.service.js';

/**
 * Department-management business rules (Feature 06). Every applied change writes
 * its audit record in the same transaction (Feature 10).
 */

// Each statement must see what was committed while the transaction waited for a row lock.
const TRANSACTION_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };

// The only columns ever read for a response.
const PUBLIC_DEPARTMENT_SELECT = {
  id: true,
  name: true,
  description: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

function departmentNotFound() {
  return createNotFoundError('Department not found');
}

// Prisma passes "contains" text into LIKE unescaped, so wildcards are escaped here.
function escapeLikePattern(term) {
  return term.replace(/[\\%_]/g, '\\$&');
}

/**
 * Name uniqueness is left to the database, which also covers concurrent
 * requests. The violation is translated here because the central mapping echoes
 * the violated target, which for the lower(name) index is not a field name.
 */
function translateWriteError(err) {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return createConflictError('A department with this name already exists');
    }
    if (err.code === 'P2025') {
      return departmentNotFound();
    }
  }
  return err;
}

function recordDepartmentEvent(tx, actorId, action, departmentId, metadata) {
  return recordAuditEvent(
    {
      actorId,
      action,
      entityType: AUDIT_ENTITY_TYPES.DEPARTMENT,
      entityId: departmentId,
      metadata,
    },
    tx,
  );
}

/**
 * Locks a department row until the transaction ends and returns its current values.
 * Raw SQL because Prisma cannot request row locks.
 *
 * @param {Prisma.TransactionClient} tx
 * @param {string} departmentId
 * @param {Prisma.Sql} lockClause
 * @throws {import('../utils/AppError.js').AppError} 404 when the department does not exist
 */
async function lockDepartment(tx, departmentId, lockClause) {
  const [department] = await tx.$queryRaw`
    SELECT is_active AS "isActive", name, description FROM departments
    WHERE id = ${departmentId}::uuid ${lockClause}`;
  if (!department) {
    throw departmentNotFound();
  }
  return department;
}

/**
 * Checks that a department may receive an employee, and keeps it that way until
 * the transaction ends.
 *
 * Employee management (Feature 07) must call this inside the same transaction
 * that assigns, reassigns or reactivates an employee. The shared lock lets
 * assignments run side by side while making deactivation wait for them.
 *
 * @param {Prisma.TransactionClient} tx
 * @param {string} departmentId - already validated as a UUID
 * @throws {import('../utils/AppError.js').AppError} 404 when the department does
 *   not exist, 409 when it is inactive
 */
export async function assertDepartmentAssignable(tx, departmentId) {
  const { isActive } = await lockDepartment(tx, departmentId, Prisma.sql`FOR SHARE`);
  if (!isActive) {
    throw createConflictError('Department is inactive');
  }
}

/**
 * Creates an active department.
 * @param {{ name: string, description?: string|null }} input - already validated
 * @param {string} actorId - the user making the request
 */
export async function createDepartment({ name, description }, actorId) {
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.department.create({
        data: { name, description },
        select: PUBLIC_DEPARTMENT_SELECT,
      });
      await recordDepartmentEvent(tx, actorId, AUDIT_ACTIONS.DEPARTMENT_CREATED, created.id);
      return created;
    }, TRANSACTION_OPTIONS);
  } catch (err) {
    throw translateWriteError(err);
  }
}

/**
 * Lists departments, newest first, optionally filtered by status and a partial name.
 * @param {{ page: number, limit: number, search?: string, isActive?: boolean }} query -
 *   already validated
 */
export async function listDepartments({ page, limit, search, isActive }) {
  const where = {
    ...(search && { name: { contains: escapeLikePattern(search), mode: 'insensitive' } }),
    ...(isActive !== undefined && { isActive }),
  };

  const [departments, total] = await Promise.all([
    prisma.department.findMany({
      where,
      select: PUBLIC_DEPARTMENT_SELECT,
      // The id breaks ties so that pages never overlap.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.department.count({ where }),
  ]);

  return {
    departments,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

/**
 * @param {string} departmentId
 * @throws {import('../utils/AppError.js').AppError} 404 when the department does not exist
 */
export async function getDepartment(departmentId) {
  const department = await prisma.department.findUnique({
    where: { id: departmentId },
    select: PUBLIC_DEPARTMENT_SELECT,
  });
  if (!department) {
    throw departmentNotFound();
  }
  return department;
}

/**
 * Updates name and/or description.
 * @param {string} departmentId
 * @param {{ name?: string, description?: string|null }} changes - already validated
 * @param {string} actorId - the user making the request
 * @throws {import('../utils/AppError.js').AppError} 404 when the department does
 *   not exist, 409 for a duplicate name
 */
export async function updateDepartment(departmentId, changes, actorId) {
  try {
    return await prisma.$transaction(async (tx) => {
      // Locked so that the recorded changes are relative to the values really replaced.
      // Not FOR UPDATE, which would needlessly block foreign-key checks.
      const current = await lockDepartment(tx, departmentId, Prisma.sql`FOR NO KEY UPDATE`);

      const updated = await tx.department.update({
        where: { id: departmentId },
        data: changes,
        select: PUBLIC_DEPARTMENT_SELECT,
      });

      const changedFields = changedFieldsBetween(current, changes);
      if (changedFields.length > 0) {
        await recordDepartmentEvent(tx, actorId, AUDIT_ACTIONS.DEPARTMENT_UPDATED, updated.id, {
          changedFields,
        });
      }
      return updated;
    }, TRANSACTION_OPTIONS);
  } catch (err) {
    throw translateWriteError(err);
  }
}

/**
 * Activates or deactivates a department. Setting the current status changes nothing.
 * @param {string} departmentId
 * @param {boolean} isActive
 * @param {string} actorId - the user making the request
 * @throws {import('../utils/AppError.js').AppError} 404 when the department does
 *   not exist, 409 when active employees block deactivation
 */
export function setDepartmentStatus(departmentId, isActive, actorId) {
  return prisma.$transaction(
    async (tx) => {
      // Locked before counting, so no assignment can slip in between the count and the update.
      const current = await lockDepartment(tx, departmentId, Prisma.sql`FOR UPDATE`);

      // A no-op must not touch updatedAt.
      if (current.isActive === isActive) {
        return tx.department.findUnique({
          where: { id: departmentId },
          select: PUBLIC_DEPARTMENT_SELECT,
        });
      }

      if (!isActive) {
        const activeEmployees = await tx.employee.count({
          where: { departmentId, status: 'ACTIVE' },
        });
        if (activeEmployees > 0) {
          throw createConflictError('A department with active employees cannot be deactivated');
        }
      }

      const updated = await tx.department.update({
        where: { id: departmentId },
        data: { isActive },
        select: PUBLIC_DEPARTMENT_SELECT,
      });
      const action = isActive
        ? AUDIT_ACTIONS.DEPARTMENT_ACTIVATED
        : AUDIT_ACTIONS.DEPARTMENT_DEACTIVATED;
      await recordDepartmentEvent(tx, actorId, action, updated.id);
      return updated;
    },
    // The employee count must see assignments committed while this waited for the row lock.
    TRANSACTION_OPTIONS,
  );
}
