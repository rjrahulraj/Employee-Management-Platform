import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { UNKNOWN_ID, createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  findDepartment,
  employeeData,
  withHeldTransaction,
  track,
  waitForBlockedBy,
} from '../helpers/departmentsApi.js';
import { assertDepartmentAssignable } from '../../src/services/department.service.js';
import { AppError } from '../../src/utils/AppError.js';
import { createApp } from '../../src/app.js';

/**
 * AC8: deactivated departments cannot receive new employee assignments. There
 * are no employee endpoints yet, so this covers the service guard that Feature
 * 07 will call inside its own transaction.
 */
describe('assertDepartmentAssignable', () => {
  beforeEach(async () => {
    await resetDb();
  });

  /** What an assignment does: guard, then write, in one transaction. */
  const assign = (departmentId) =>
    prisma.$transaction(async (tx) => {
      await assertDepartmentAssignable(tx, departmentId);
      return tx.employee.create({ data: employeeData(departmentId) });
    });

  async function expectRejected(promise, status, code) {
    const error = await promise.then(
      () => null,
      (reason) => reason,
    );
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ status, code });
  }

  it('lets an active department receive an employee without modifying it', async () => {
    const department = await createDepartment();

    await expect(assign(department.id)).resolves.toBeDefined();

    expect(await prisma.employee.count()).toBe(1);
    expect(await findDepartment(department.id)).toEqual(department);
  });

  it('throws 404 for a department that does not exist', async () => {
    await expectRejected(assign(UNKNOWN_ID), 404, 'NOT_FOUND');
    expect(await prisma.employee.count()).toBe(0);
  });

  it('throws 409 for an inactive department, so nothing is assigned', async () => {
    const department = await createDepartment({ isActive: false });

    await expectRejected(assign(department.id), 409, 'CONFLICT');
    expect(await prisma.employee.count()).toBe(0);
  });

  it('follows deactivation and reactivation made through the API', async () => {
    const api = request(createApp());
    const client = departmentsClient(api, await createAdminSession());
    const department = await createDepartment();

    expect((await client.setStatus(department.id, { isActive: false })).status).toBe(200);
    await expectRejected(assign(department.id), 409, 'CONFLICT');

    expect((await client.setStatus(department.id, { isActive: true })).status).toBe(200);
    await expect(assign(department.id)).resolves.toBeDefined();
  });

  it('takes a shared lock, so two assignments do not block each other', async () => {
    const department = await createDepartment();
    const guard = (tx) => assertDepartmentAssignable(tx, department.id);

    await withHeldTransaction(guard, async ({ observer, holderPid }) => {
      const second = track(() => prisma.$transaction(guard));

      const blockedPid = await waitForBlockedBy(observer, holderPid, second);

      expect(blockedPid).toBeNull();
      expect(second.settled).toBe(true);
      await second.promise;
    });
  });
});
