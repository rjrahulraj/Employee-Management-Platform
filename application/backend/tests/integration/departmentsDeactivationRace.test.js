import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  findDepartment,
  countActiveEmployees,
  employeeData,
  withHeldTransaction,
  track,
  waitForBlockedBy,
} from '../helpers/departmentsApi.js';
import { assertDepartmentAssignable } from '../../src/services/department.service.js';
import { createApp } from '../../src/app.js';

/**
 * Deactivation versus a concurrent employee assignment: FR9, AC7, AC8, plan
 * section 6. An inactive department must never end up with an active employee.
 */
describe('deactivation racing an employee assignment', () => {
  let client;
  let department;

  beforeEach(async () => {
    await resetDb();
    client = departmentsClient(request(createApp()), await createAdminSession());
    department = await createDepartment({ name: 'Contested' });
  });

  const deactivate = () => client.setStatus(department.id, { isActive: false });
  const addEmployee = (tx) => tx.employee.create({ data: employeeData(department.id) });

  async function expectActiveWithOneEmployee() {
    expect((await findDepartment(department.id)).isActive).toBe(true);
    expect(await countActiveEmployees(department.id)).toBe(1);
  }

  describe('the assignment holds the guard first', () => {
    it.each([
      ['has already inserted the employee', true],
      // No employee row exists yet, so only the guard's own lock can delay the request.
      ['has not inserted the employee yet', false],
    ])('makes deactivation wait, then 409, when the assignment %s', async (_label, early) => {
      const acquire = async (tx) => {
        await assertDepartmentAssignable(tx, department.id);
        if (early) await addEmployee(tx);
      };

      const { res, blockedPid } = await withHeldTransaction(
        acquire,
        async ({ observer, holderPid, commit }) => {
          const pending = track(deactivate);
          const pid = await waitForBlockedBy(observer, holderPid, pending);
          await commit(early ? undefined : addEmployee);
          return { res: await pending.promise, blockedPid: pid };
        },
      );

      expect(blockedPid, 'deactivation did not wait for the assignment').not.toBeNull();
      expectError(res, 409, 'CONFLICT');
      await expectActiveWithOneEmployee();
    });
  });

  it('makes the guard wait for a deactivation in flight, then reject with 409', async () => {
    // Locking employees stalls the deactivation at its employee count, after it
    // has locked the department row and before it commits.
    const outcome = await withHeldTransaction(
      (tx) => tx.$executeRawUnsafe('LOCK TABLE employees IN ACCESS EXCLUSIVE MODE'),
      async ({ observer, holderPid, commit }) => {
        const deactivation = track(deactivate);
        const deactivationPid = await waitForBlockedBy(observer, holderPid, deactivation);
        expect(deactivationPid, 'deactivation never reached the employee count').not.toBeNull();

        const assignment = track(() =>
          prisma.$transaction(
            async (tx) => {
              await assertDepartmentAssignable(tx, department.id);
              await addEmployee(tx);
            },
            { timeout: 10000 },
          ),
        );
        const assignmentPid = await waitForBlockedBy(observer, deactivationPid, assignment);
        await commit();

        const [res, assignmentResult] = await Promise.allSettled([
          deactivation.promise,
          assignment.promise,
        ]);
        return { res: res.value, assignmentResult, assignmentPid };
      },
    );

    expect(outcome.assignmentPid, 'the guard did not wait for the deactivation').not.toBeNull();
    expect(outcome.res.status, JSON.stringify(outcome.res.body)).toBe(200);
    expect(outcome.assignmentResult.status).toBe('rejected');
    expect(outcome.assignmentResult.reason).toMatchObject({ status: 409 });
    expect((await findDepartment(department.id)).isActive).toBe(false);
    expect(await countActiveEmployees(department.id)).toBe(0);
  });

  it('keeps the invariant across repeated unforced attempts', async () => {
    for (let iteration = 0; iteration < 10; iteration += 1) {
      department = await createDepartment({ name: `Unforced ${iteration}` });

      const [res, assignment] = await Promise.all([
        deactivate(),
        prisma
          .$transaction(async (tx) => {
            await assertDepartmentAssignable(tx, department.id);
            await addEmployee(tx);
          })
          .then(
            () => ({ ok: true }),
            (error) => ({ ok: false, error }),
          ),
      ]);

      if (assignment.ok) {
        expectError(res, 409, 'CONFLICT');
        await expectActiveWithOneEmployee();
      } else {
        expect(assignment.error).toMatchObject({ status: 409 });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect((await findDepartment(department.id)).isActive).toBe(false);
        expect(await countActiveEmployees(department.id)).toBe(0);
      }
    }
  });
});
