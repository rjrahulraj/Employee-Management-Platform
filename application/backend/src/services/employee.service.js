import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { AppError, createNotFoundError } from '../utils/AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../constants/audit.js';
import { assertDepartmentAssignable } from './department.service.js';
import { changedFieldsBetween, recordAuditEvent } from './audit.service.js';

/**
 * Employee-management business rules (Feature 07).
 *
 * Invariant: an active employee never ends up in an inactive department. Every
 * write that could break it locks the employee row first and the department row
 * second; keeping that order everywhere avoids deadlocks.
 *
 * Every applied change writes its audit record in the same transaction (Feature 10).
 */

// The only columns ever read for a response.
export const PUBLIC_EMPLOYEE_SELECT = {
  id: true,
  employeeCode: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  designation: true,
  joiningDate: true,
  status: true,
  departmentId: true,
  department: { select: { id: true, name: true, isActive: true } },
  createdAt: true,
  updatedAt: true,
};

// API sort field to column.
const SORT_COLUMNS = {
  firstName: 'firstName',
  lastName: 'lastName',
  employeeCode: 'employeeCode',
  dateOfJoining: 'joiningDate',
  createdAt: 'createdAt',
};

// Each statement must see what was committed while the transaction waited for a row lock.
const TRANSACTION_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };

// The API names the date differently, without a time, and exposes the status as a boolean.
export function toPublicEmployee({ joiningDate, status, ...employee }) {
  return {
    ...employee,
    dateOfJoining: joiningDate.toISOString().slice(0, 10),
    isActive: status === 'ACTIVE',
  };
}

function employeeNotFound() {
  return createNotFoundError('Employee not found');
}

/**
 * Duplicates are left to the unique constraints, which also cover concurrent
 * requests. The violation is translated here because the central mapping echoes
 * the violated target, which holds column names rather than API field names.
 */
function translateWriteError(err) {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
    const field = String(err.meta?.target).includes('email') ? 'email' : 'employeeCode';
    return new AppError(
      HTTP_STATUS.CONFLICT,
      ERROR_CODES.CONFLICT,
      'An employee with the same value already exists',
      [{ field, message: 'Value already in use' }],
    );
  }
  return err;
}

async function runWriteTransaction(work) {
  try {
    return toPublicEmployee(await prisma.$transaction(work, TRANSACTION_OPTIONS));
  } catch (err) {
    throw translateWriteError(err);
  }
}

function recordEmployeeEvent(tx, actorId, action, employeeId, metadata) {
  return recordAuditEvent(
    { actorId, action, entityType: AUDIT_ENTITY_TYPES.EMPLOYEE, entityId: employeeId, metadata },
    tx,
  );
}

/**
 * Locks an employee row until the transaction ends, so that its values cannot
 * change between a decision and the write that depends on it. The values are
 * returned in the form of the API input, so that they can be compared with it.
 * Raw SQL because Prisma cannot request row locks.
 *
 * @param {Prisma.TransactionClient} tx
 * @param {string} employeeId
 * @throws {import('../utils/AppError.js').AppError} 404 when the employee does not exist
 */
async function lockEmployee(tx, employeeId) {
  const [employee] = await tx.$queryRaw`
    SELECT department_id AS "departmentId", status::text AS status,
      first_name AS "firstName", last_name AS "lastName", email, phone, designation,
      to_char(joining_date, 'YYYY-MM-DD') AS "dateOfJoining"
    FROM employees
    WHERE id = ${employeeId}::uuid FOR UPDATE`;
  if (!employee) {
    throw employeeNotFound();
  }
  return employee;
}

/**
 * Creates an active employee. No login account is created.
 * @param {{ employeeCode: string, firstName: string, lastName: string, email: string,
 *   phone?: string|null, departmentId: string, designation: string,
 *   dateOfJoining: string }} input - already validated
 * @param {string} actorId - the user making the request
 * @throws {import('../utils/AppError.js').AppError} 404 for an unknown department,
 *   409 for an inactive one or a duplicate code or email
 */
export function createEmployee({ dateOfJoining, ...fields }, actorId) {
  return runWriteTransaction(async (tx) => {
    await assertDepartmentAssignable(tx, fields.departmentId);
    const created = await tx.employee.create({
      data: { ...fields, joiningDate: new Date(dateOfJoining) },
      select: PUBLIC_EMPLOYEE_SELECT,
    });
    await recordEmployeeEvent(tx, actorId, AUDIT_ACTIONS.EMPLOYEE_CREATED, created.id);
    return created;
  });
}

// Prisma passes these filters to ILIKE without escaping, so "%", "_" and "\" in user
// input would otherwise act as wildcards or escapes.
function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

const toStatus = (isActive) => (isActive ? 'ACTIVE' : 'INACTIVE');

/**
 * Conditions of which at least one must hold for an employee to match a search term.
 *
 * The full name is not a column, and Prisma cannot filter on a concatenation. A term
 * is part of "first last" across the separating space exactly when, for one of the
 * term's spaces, firstName ends with what precedes it and lastName starts with what
 * follows it. The term is trimmed, so neither side is ever empty.
 *
 * Names are stored trimmed and at most 100 characters long, so a split with a longer
 * side, or a side with a space next to the separator, is skipped as it cannot match.
 * This keeps a term full of spaces from producing hundreds of conditions.
 *
 * @param {string} search - trimmed and not empty
 */
function searchConditions(search) {
  const contains = { contains: escapeLike(search), mode: 'insensitive' };
  const conditions = [
    { firstName: contains },
    { lastName: contains },
    { email: contains },
    { employeeCode: contains },
  ];

  for (let space = search.indexOf(' '); space !== -1; space = search.indexOf(' ', space + 1)) {
    const before = search.slice(0, space);
    const after = search.slice(space + 1);
    if (
      before.length > 100 ||
      before.endsWith(' ') ||
      after.length > 100 ||
      after.startsWith(' ')
    ) {
      continue;
    }

    conditions.push({
      AND: [
        { firstName: { endsWith: escapeLike(before), mode: 'insensitive' } },
        { lastName: { startsWith: escapeLike(after), mode: 'insensitive' } },
      ],
    });
  }

  return conditions;
}

/**
 * Lists employees matching every given filter, newest first unless sorted otherwise.
 * Filtering, sorting, counting and paging all happen in the database.
 * @param {{ page: number, limit: number, search?: string, departmentId?: string,
 *   isActive?: boolean, designation?: string, dateFrom?: string, dateTo?: string,
 *   sortBy: keyof typeof SORT_COLUMNS, sortOrder: 'asc'|'desc' }} query - already
 *   validated; an empty search is ignored, the date bounds are inclusive
 */
export async function listEmployees(query) {
  const { page, limit, search, departmentId, isActive } = query;
  const { designation, dateFrom, dateTo, sortBy, sortOrder } = query;

  // Shared by the page and the total, so the two cannot disagree on what matches.
  // Prisma ignores conditions that are undefined.
  const where = {
    OR: search ? searchConditions(search) : undefined,
    departmentId,
    status: isActive === undefined ? undefined : toStatus(isActive),
    // Without wildcards, a case-insensitive "equals" matches the whole value.
    designation: designation && { equals: escapeLike(designation), mode: 'insensitive' },
    joiningDate: {
      gte: dateFrom && new Date(dateFrom),
      lte: dateTo && new Date(dateTo),
    },
  };

  const [employees, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      select: PUBLIC_EMPLOYEE_SELECT,
      // The id breaks ties so that pages never overlap.
      orderBy: [{ [SORT_COLUMNS[sortBy]]: sortOrder }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.employee.count({ where }),
  ]);

  return {
    employees: employees.map(toPublicEmployee),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

/**
 * @param {string} employeeId
 * @throws {import('../utils/AppError.js').AppError} 404 when the employee does not exist
 */
export async function getEmployee(employeeId) {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: PUBLIC_EMPLOYEE_SELECT,
  });
  if (!employee) {
    throw employeeNotFound();
  }
  return toPublicEmployee(employee);
}

/**
 * Updates profile fields and/or moves the employee to another department. The
 * department is checked only when it changes, so resending the current one still
 * works after it has been deactivated.
 * @param {string} employeeId
 * @param {{ firstName?: string, lastName?: string, email?: string, phone?: string|null,
 *   departmentId?: string, designation?: string, dateOfJoining?: string }} changes -
 *   already validated
 * @param {string} actorId - the user making the request
 * @throws {import('../utils/AppError.js').AppError} 404 for an unknown employee or
 *   department, 409 for an inactive department or a duplicate email
 */
export function updateEmployee(employeeId, changes, actorId) {
  const { dateOfJoining, ...fields } = changes;

  return runWriteTransaction(async (tx) => {
    const current = await lockEmployee(tx, employeeId);
    const reassigned = Boolean(fields.departmentId) && fields.departmentId !== current.departmentId;

    if (reassigned) {
      await assertDepartmentAssignable(tx, fields.departmentId);
    }

    const updated = await tx.employee.update({
      where: { id: employeeId },
      data: { ...fields, ...(dateOfJoining && { joiningDate: new Date(dateOfJoining) }) },
      select: PUBLIC_EMPLOYEE_SELECT,
    });

    if (reassigned) {
      await recordEmployeeEvent(
        tx,
        actorId,
        AUDIT_ACTIONS.EMPLOYEE_DEPARTMENT_REASSIGNED,
        updated.id,
        { departmentId: { from: current.departmentId, to: fields.departmentId } },
      );
    }
    // The department has its own event, so it is not listed among the changed fields.
    const changedFields = changedFieldsBetween(current, changes).filter(
      (field) => field !== 'departmentId',
    );
    if (changedFields.length > 0) {
      await recordEmployeeEvent(tx, actorId, AUDIT_ACTIONS.EMPLOYEE_UPDATED, updated.id, {
        changedFields,
      });
    }
    return updated;
  });
}

/**
 * Activates or deactivates an employee. Setting the current status changes nothing.
 * @param {string} employeeId
 * @param {boolean} isActive
 * @param {string} actorId - the user making the request
 * @throws {import('../utils/AppError.js').AppError} 404 when the employee does not
 *   exist, 409 when reactivating into an inactive department
 */
export function setEmployeeStatus(employeeId, isActive, actorId) {
  const status = toStatus(isActive);

  return runWriteTransaction(async (tx) => {
    const current = await lockEmployee(tx, employeeId);

    // A no-op must not touch updatedAt.
    if (current.status === status) {
      return tx.employee.findUnique({
        where: { id: employeeId },
        select: PUBLIC_EMPLOYEE_SELECT,
      });
    }

    if (isActive) {
      await assertDepartmentAssignable(tx, current.departmentId);
    }

    const updated = await tx.employee.update({
      where: { id: employeeId },
      data: { status },
      select: PUBLIC_EMPLOYEE_SELECT,
    });
    const action = isActive ? AUDIT_ACTIONS.EMPLOYEE_ACTIVATED : AUDIT_ACTIONS.EMPLOYEE_DEACTIVATED;
    await recordEmployeeEvent(tx, actorId, action, updated.id);
    return updated;
  });
}
