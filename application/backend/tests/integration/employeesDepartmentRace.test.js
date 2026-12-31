import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  createEmployee,
  findDepartment,
  countActiveEmployees,
  withHeldTransaction,
  track,
  waitForBlockedBy,
} from '../helpers/departmentsApi.js';
import {
  employeesClient,
  newEmployeeBody,
  findEmployee,
  countActiveEmployeesInInactiveDepartments,
  holdEmployeeWrites,
  holdDepartmentWrites,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';

/**
 * Department deactivation versus a concurrent employee assignment: FR10, AC7,
 * spec section 9, plan section 6. No active employee may ever end up in an
 * inactive department. Every interleaving is forced with database locks.
 */
let employees;
let departments;

beforeEach(async () => {
  await resetDb();
  const api = request(createApp());
  const admin = await createAdminSession();
  employees = employeesClient(api, admin);
  departments = departmentsClient(api, admin);
});

const deactivate = (department) => departments.setStatus(department.id, { isActive: false });

// Each scenario puts an active employee into `contested`, in a different way.
const SCENARIOS = [
  {
    name: 'creating an employee',
    successStatus: 201,
    prepare: async () => null,
    assign: (contested) => employees.create(newEmployeeBody(contested.id)),
  },
  {
    name: 'reassigning an employee',
    successStatus: 200,
    prepare: async () => createEmployee((await createDepartment()).id),
    assign: (contested, employee) => employees.update(employee.id, { departmentId: contested.id }),
  },
  {
    name: 'reactivating an employee',
    successStatus: 200,
    prepare: async (contested) => createEmployee(contested.id, { status: 'INACTIVE' }),
    assign: (_contested, employee) => employees.setStatus(employee.id, { isActive: true }),
  },
];

describe.each(SCENARIOS)('deactivation racing $name', ({ successStatus, prepare, assign }) => {
  let contested;
  let employee;

  beforeEach(async () => {
    contested = await createDepartment({ name: 'Contested' });
    employee = await prepare(contested);
  });

  it('makes deactivation wait for the assignment, then answer 409', async () => {
    const outcome = await withHeldTransaction(
      holdEmployeeWrites,
      async ({ observer, holderPid, commit }) => {
        // Stalls at its write, after it has checked and locked the department.
        const assignment = track(() => assign(contested, employee));
        const assignmentPid = await waitForBlockedBy(observer, holderPid, assignment);
        expect(assignmentPid, 'the assignment never reached its write').not.toBeNull();

        const deactivation = track(() => deactivate(contested));
        const deactivationPid = await waitForBlockedBy(observer, assignmentPid, deactivation);
        await commit();

        return {
          assigned: await assignment.promise,
          deactivated: await deactivation.promise,
          deactivationPid,
        };
      },
    );

    expect(outcome.deactivationPid, 'deactivation did not wait').not.toBeNull();
    expect(outcome.assigned.status, JSON.stringify(outcome.assigned.body)).toBe(successStatus);
    expectError(outcome.deactivated, 409, 'CONFLICT');
    expect((await findDepartment(contested.id)).isActive).toBe(true);
    expect(await countActiveEmployees(contested.id)).toBe(1);
  });

  it('makes the assignment wait for a deactivation in flight, then answer 409', async () => {
    const outcome = await withHeldTransaction(
      holdDepartmentWrites,
      async ({ observer, holderPid, commit }) => {
        // Stalls after locking the department row, before it commits.
        const deactivation = track(() => deactivate(contested));
        const deactivationPid = await waitForBlockedBy(observer, holderPid, deactivation);
        expect(deactivationPid, 'deactivation never reached its write').not.toBeNull();

        const assignment = track(() => assign(contested, employee));
        const assignmentPid = await waitForBlockedBy(observer, deactivationPid, assignment);
        await commit();

        return {
          deactivated: await deactivation.promise,
          assigned: await assignment.promise,
          assignmentPid,
        };
      },
    );

    expect(outcome.assignmentPid, 'the assignment did not wait').not.toBeNull();
    expect(outcome.deactivated.status, JSON.stringify(outcome.deactivated.body)).toBe(200);
    expectError(outcome.assigned, 409, 'CONFLICT');
    expect((await findDepartment(contested.id)).isActive).toBe(false);
    expect(await countActiveEmployees(contested.id)).toBe(0);
    // The rejected request left the employee as it was.
    if (employee) expect(await findEmployee(employee.id)).toEqual(employee);
    else expect(await prisma.employee.count()).toBe(0);
  });

  it('keeps the invariant across repeated unforced attempts', async () => {
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const target = await createDepartment({ name: `Unforced ${iteration}` });
      const subject = await prepare(target);

      const [deactivated, assigned] = await Promise.all([
        deactivate(target),
        assign(target, subject),
      ]);

      // Exactly one of the two wins.
      expect([assigned.status, deactivated.status]).toEqual(
        assigned.status === successStatus ? [successStatus, 409] : [409, 200],
      );
      expect(await countActiveEmployeesInInactiveDepartments()).toBe(0);
    }
  });
});

/**
 * The employee itself changes while a request is in flight. A decision based on
 * a department read before that change would break the invariant.
 */
describe('a request racing a concurrent move of the same employee', () => {
  let original;

  beforeEach(async () => {
    original = await createDepartment({ name: 'Original' });
  });

  /** Holds `move` uncommitted, starts `send`, and commits once `send` is blocked. */
  function commitMoveDuring(move, send) {
    return withHeldTransaction(move, async ({ observer, holderPid, commit }) => {
      const pending = track(send);
      const blockedPid = await waitForBlockedBy(observer, holderPid, pending);
      await commit();
      return { res: await pending.promise, blockedPid };
    });
  }

  it('does not reactivate the employee into an inactive department', async () => {
    const closed = await createDepartment({ name: 'Closed', isActive: false });
    const employee = await createEmployee(original.id, { status: 'INACTIVE' });

    const { res, blockedPid } = await commitMoveDuring(
      (tx) => tx.employee.update({ where: { id: employee.id }, data: { departmentId: closed.id } }),
      () => employees.setStatus(employee.id, { isActive: true }),
    );

    expect(blockedPid, 'the request did not overlap the move').not.toBeNull();
    expectError(res, 409, 'CONFLICT');
    expect(await findEmployee(employee.id)).toMatchObject({
      departmentId: closed.id,
      status: 'INACTIVE',
    });
  });

  it('does not move the employee back into a department deactivated meanwhile', async () => {
    const next = await createDepartment({ name: 'Next' });
    const employee = await createEmployee(original.id);

    const { res, blockedPid } = await commitMoveDuring(
      async (tx) => {
        await tx.employee.update({ where: { id: employee.id }, data: { departmentId: next.id } });
        await tx.department.update({ where: { id: original.id }, data: { isActive: false } });
      },
      // The second field guarantees a write, so the request must meet the row lock.
      () => employees.update(employee.id, { departmentId: original.id, designation: 'Lead' }),
    );

    expect(blockedPid, 'the request did not overlap the move').not.toBeNull();
    // Once unblocked, the request sees the move, so going back is a reassignment.
    expectError(res, 409, 'CONFLICT');
    expect(await countActiveEmployeesInInactiveDepartments()).toBe(0);
    expect((await findEmployee(employee.id)).departmentId).toBe(next.id);
  });
});
