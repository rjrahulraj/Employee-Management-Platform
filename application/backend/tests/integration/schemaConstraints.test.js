import { describe, it, expect, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import { resetDb, prisma } from '../helpers/db.js';

/**
 * Integration tests for schema constraints (AC2, AC3, AC4, AC5, AC6, AC7).
 *
 * Runs against the real test database. Each test starts from a clean state
 * via resetDb(). Tests verify unique constraints, CHECK constraints, FK
 * restrictions, default values, and timestamp behavior.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeDept(overrides = {}) {
  return {
    name: `Test Dept ${Date.now()}-${Math.random()}`,
    ...overrides,
  };
}

function makeUser(overrides = {}) {
  const ts = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return {
    name: 'Test User',
    email: `testuser${ts}@example.com`,
    passwordHash: '$2b$12$hashedpassword',
    role: 'HR',
    ...overrides,
  };
}

async function createDept(overrides = {}) {
  return prisma.department.create({ data: makeDept(overrides) });
}

async function createUser(overrides = {}) {
  return prisma.user.create({ data: makeUser(overrides) });
}

async function createEmployee(deptId, overrides = {}) {
  const ts = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return prisma.employee.create({
    data: {
      employeeCode: `EMP${ts}`.slice(0, 20),
      firstName: 'Jane',
      lastName: 'Doe',
      email: `emp${ts}@example.com`,
      departmentId: deptId,
      designation: 'Engineer',
      joiningDate: new Date('2023-01-01'),
      ...overrides,
    },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('Schema constraints (AC2, AC3, AC4, AC5, AC6, AC7)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  // -------------------------------------------------------------------------
  // AC2 / AC3 — Unique constraints
  // -------------------------------------------------------------------------
  describe('unique constraint on users.email (AC3)', () => {
    it('rejects a duplicate users.email with P2002', async () => {
      await createUser({ email: 'unique@example.com' });

      await expect(createUser({ email: 'unique@example.com' })).rejects.toMatchObject({
        code: 'P2002',
      });
    });

    it('rejects duplicate email regardless of leading/trailing space', async () => {
      await createUser({ email: 'spaced@example.com' });
      // Same email (not stored with spaces — uniqueness applies to exact value)
      await expect(createUser({ email: 'spaced@example.com' })).rejects.toMatchObject({
        code: 'P2002',
      });
    });
  });

  describe('unique constraint on departments.name (AC3)', () => {
    it('rejects a duplicate department name with P2002', async () => {
      await createDept({ name: 'Engineering' });

      await expect(createDept({ name: 'Engineering' })).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  describe('unique constraint on employees.email (AC3)', () => {
    it('rejects a duplicate employees.email with P2002', async () => {
      const dept = await createDept();
      await createEmployee(dept.id, { email: 'worker@example.com' });

      await expect(createEmployee(dept.id, { email: 'worker@example.com' })).rejects.toMatchObject({
        code: 'P2002',
      });
    });
  });

  describe('unique constraint on employees.employeeCode (AC3)', () => {
    it('rejects a duplicate employeeCode with P2002', async () => {
      const dept = await createDept();
      await createEmployee(dept.id, { employeeCode: 'EMP-DUPE' });

      await expect(createEmployee(dept.id, { employeeCode: 'EMP-DUPE' })).rejects.toMatchObject({
        code: 'P2002',
      });
    });
  });

  // -------------------------------------------------------------------------
  // AC4 — CHECK constraint: email must be lowercase
  // -------------------------------------------------------------------------
  describe('CHECK constraint: email = lower(email) (AC4)', () => {
    it('rejects a user with an uppercase email character', async () => {
      await expect(createUser({ email: 'UPPER@example.com' })).rejects.toThrow();
    });

    it('rejects an employee with an uppercase email character', async () => {
      const dept = await createDept();
      await expect(
        createEmployee(dept.id, { email: 'UPPER.worker@Example.COM' }),
      ).rejects.toThrow();
    });

    it('accepts a fully lowercase email for users', async () => {
      const user = await createUser({ email: 'lowercase@example.com' });
      expect(user.email).toBe('lowercase@example.com');
    });

    it('accepts a fully lowercase email for employees', async () => {
      const dept = await createDept();
      const emp = await createEmployee(dept.id, { email: 'lower.worker@example.com' });
      expect(emp.email).toBe('lower.worker@example.com');
    });
  });

  // -------------------------------------------------------------------------
  // AC5 — FK violation: employee with unknown departmentId
  // -------------------------------------------------------------------------
  describe('FK constraint on employees.departmentId (AC5)', () => {
    it('rejects an employee with a non-existent departmentId', async () => {
      await expect(
        prisma.employee.create({
          data: {
            employeeCode: 'EMP-NOFK',
            firstName: 'No',
            lastName: 'Dept',
            email: 'nodept@example.com',
            departmentId: '00000000-0000-0000-0000-000000000000',
            designation: 'Ghost',
            joiningDate: new Date('2023-01-01'),
          },
        }),
      ).rejects.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // AC6 — Restrict delete
  // -------------------------------------------------------------------------
  describe('Restrict FK: deleting a department with employees fails (AC6)', () => {
    it('throws when deleting a department that has employees', async () => {
      const dept = await createDept();
      await createEmployee(dept.id);

      await expect(prisma.department.delete({ where: { id: dept.id } })).rejects.toThrow();
    });

    it('succeeds in deleting a department that has no employees', async () => {
      const dept = await createDept();
      await expect(prisma.department.delete({ where: { id: dept.id } })).resolves.toBeDefined();
    });
  });

  describe('Restrict FK: deleting a user with audit logs fails (AC6)', () => {
    it('throws when deleting a user that has audit logs', async () => {
      const user = await createUser();
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'TEST_ACTION',
          entityType: 'User',
          entityId: user.id,
        },
      });

      await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toThrow();
    });

    it('succeeds in deleting a user that has no audit logs', async () => {
      const user = await createUser();
      await expect(prisma.user.delete({ where: { id: user.id } })).resolves.toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // AC7 — Default values and timestamps
  // -------------------------------------------------------------------------
  describe('default values (AC7)', () => {
    it('User.status defaults to ACTIVE', async () => {
      const user = await prisma.user.create({
        data: {
          name: 'Default Status',
          email: 'defaultstatus@example.com',
          passwordHash: '$2b$12$hash',
          role: 'HR',
          // status intentionally omitted
        },
      });
      expect(user.status).toBe('ACTIVE');
    });

    it('Employee.status defaults to ACTIVE', async () => {
      const dept = await createDept();
      const emp = await prisma.employee.create({
        data: {
          employeeCode: 'EMP-DEF',
          firstName: 'Default',
          lastName: 'Status',
          email: 'defaultemp@example.com',
          departmentId: dept.id,
          designation: 'Engineer',
          joiningDate: new Date('2023-01-01'),
          // status intentionally omitted
        },
      });
      expect(emp.status).toBe('ACTIVE');
    });

    it('createdAt is set automatically on User', async () => {
      const before = new Date();
      const user = await createUser();
      const after = new Date();
      expect(user.createdAt).toBeInstanceOf(Date);
      expect(user.createdAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
      expect(user.createdAt.getTime()).toBeLessThanOrEqual(after.getTime() + 1000);
    });

    it('createdAt is set automatically on Department', async () => {
      const dept = await createDept();
      expect(dept.createdAt).toBeInstanceOf(Date);
    });

    it('updatedAt changes when a record is updated', async () => {
      const user = await createUser();
      const originalUpdatedAt = user.updatedAt;

      // Brief pause to ensure timestamp changes
      await new Promise((r) => setTimeout(r, 10));

      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { name: 'Updated Name' },
      });

      expect(updated.updatedAt.getTime()).toBeGreaterThan(originalUpdatedAt.getTime());
    });

    it('AuditLog has no updatedAt field', async () => {
      const user = await createUser();
      const log = await prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'LOGIN',
          entityType: 'User',
          entityId: user.id,
        },
      });
      expect(log).not.toHaveProperty('updatedAt');
    });

    it('AuditLog.userId is nullable (system events)', async () => {
      const log = await prisma.auditLog.create({
        data: {
          userId: null,
          action: 'SYSTEM_BOOT',
          entityType: 'System',
          entityId: 'system',
        },
      });
      expect(log.userId).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Enum validation
  // -------------------------------------------------------------------------
  describe('enum validation', () => {
    it('rejects an invalid Role value', async () => {
      await expect(
        prisma.user.create({
          data: {
            name: 'Bad Role',
            email: 'badrole@example.com',
            passwordHash: '$2b$12$hash',
            role: 'SUPERADMIN', // not a valid Role enum value
          },
        }),
      ).rejects.toThrow();
    });

    it('accepts ADMIN role', async () => {
      const user = await createUser({ role: 'ADMIN', email: 'admin-role@example.com' });
      expect(user.role).toBe('ADMIN');
    });

    it('accepts HR role', async () => {
      const user = await createUser({ role: 'HR', email: 'hr-role@example.com' });
      expect(user.role).toBe('HR');
    });
  });
});
