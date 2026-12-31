import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { AppError, createNotFoundError } from '../utils/AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';
import { assertDepartmentAssignable } from './department.service.js';

/**
 * Employee-management business rules (Feature 07).
 *
 * Invariant: an active employee never ends up in an inactive department. Every
 * write that could break it locks the employee row first and the department row
 * second; keeping that order everywhere avoids deadlocks.
 */

// The only columns ever read for a response.
const PUBLIC_EMPLOYEE_SELECT = {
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

// Each statement must see what was committed while the transaction waited for a row lock.
const TRANSACTION_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted };

// The API names the date differently, without a time, and exposes the status as a boolean.
function toPublicEmployee({ joiningDate, status, ...employee }) {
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

/**
 * Locks an employee row until the transaction ends, so that its department and
 * status cannot change between a decision and the write that depends on it.
 * Raw SQL because Prisma cannot request row locks.
 *
 * @param {Prisma.TransactionClient} tx
 * @param {string} employeeId
 * @throws {import('../utils/AppError.js').AppError} 404 when the employee does not exist
 */
async function lockEmployee(tx, employeeId) {
  const [employee] = await tx.$queryRaw`
    SELECT department_id AS "departmentId", status::text AS status FROM employees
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
 * @throws {import('../utils/AppError.js').AppError} 404 for an unknown department,
 *   409 for an inactive one or a duplicate code or email
 */
export function createEmployee({ dateOfJoining, ...fields }) {
  return runWriteTransaction(async (tx) => {
    await assertDepartmentAssignable(tx, fields.departmentId);
    return tx.employee.create({
      data: { ...fields, joiningDate: new Date(dateOfJoining) },
      select: PUBLIC_EMPLOYEE_SELECT,
    });
  });
}

/**
 * Lists employees, newest first.
 * @param {{ page: number, limit: number }} query - already validated
 */
export async function listEmployees({ page, limit }) {
  const [employees, total] = await Promise.all([
    prisma.employee.findMany({
      select: PUBLIC_EMPLOYEE_SELECT,
      // The id breaks ties so that pages never overlap.
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.employee.count(),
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
 * @throws {import('../utils/AppError.js').AppError} 404 for an unknown employee or
 *   department, 409 for an inactive department or a duplicate email
 */
export function updateEmployee(employeeId, { dateOfJoining, ...fields }) {
  return runWriteTransaction(async (tx) => {
    const current = await lockEmployee(tx, employeeId);

    if (fields.departmentId && fields.departmentId !== current.departmentId) {
      await assertDepartmentAssignable(tx, fields.departmentId);
    }

    return tx.employee.update({
      where: { id: employeeId },
      data: { ...fields, ...(dateOfJoining && { joiningDate: new Date(dateOfJoining) }) },
      select: PUBLIC_EMPLOYEE_SELECT,
    });
  });
}

/**
 * Activates or deactivates an employee. Setting the current status changes nothing.
 * @param {string} employeeId
 * @param {boolean} isActive
 * @throws {import('../utils/AppError.js').AppError} 404 when the employee does not
 *   exist, 409 when reactivating into an inactive department
 */
export function setEmployeeStatus(employeeId, isActive) {
  const status = isActive ? 'ACTIVE' : 'INACTIVE';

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

    return tx.employee.update({
      where: { id: employeeId },
      data: { status },
      select: PUBLIC_EMPLOYEE_SELECT,
    });
  });
}
