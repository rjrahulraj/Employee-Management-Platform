import { describe, it, expect, beforeEach } from 'vitest';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import bcrypt from 'bcryptjs';
import { resetDb, prisma } from '../helpers/db.js';

/**
 * Integration tests for the seed script (AC13).
 *
 * Runs the seed via child_process so the full module-level guard logic
 * and upsert behaviour are exercised. Each test starts from a clean DB
 * via resetDb(). SEED_* env vars are test-only values, not production secrets.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SEED_SCRIPT = path.resolve(__dirname, '../../prisma/seed.js');

const SEED_ADMIN_EMAIL = 'admin@seedtest.example.com';
const SEED_ADMIN_PASSWORD = 'AdminSeedPass1!';
const SEED_HR_EMAIL = 'hr@seedtest.example.com';
const SEED_HR_PASSWORD = 'HrSeedPass1!';

function runSeed(extraEnv = {}) {
  execSync(`node ${SEED_SCRIPT}`, {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      SEED_ADMIN_EMAIL,
      SEED_ADMIN_PASSWORD,
      SEED_HR_EMAIL,
      SEED_HR_PASSWORD,
      ...extraEnv,
    },
    stdio: 'pipe',
  });
}

describe('seed script (AC13)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  // -------------------------------------------------------------------------
  // Record counts after seeding
  // -------------------------------------------------------------------------
  describe('record counts', () => {
    it('creates exactly 2 users', async () => {
      runSeed();
      const count = await prisma.user.count();
      expect(count).toBe(2);
    });

    it('creates exactly 4 departments', async () => {
      runSeed();
      const count = await prisma.department.count();
      expect(count).toBe(4);
    });

    it('creates exactly 12 employees', async () => {
      runSeed();
      const count = await prisma.employee.count();
      expect(count).toBe(12);
    });
  });

  // -------------------------------------------------------------------------
  // User roles and credentials
  // -------------------------------------------------------------------------
  describe('user roles and credentials', () => {
    it('creates the ADMIN user with the correct role', async () => {
      runSeed();
      const admin = await prisma.user.findUnique({
        where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      });
      expect(admin).not.toBeNull();
      expect(admin.role).toBe('ADMIN');
    });

    it('creates the HR user with the correct role', async () => {
      runSeed();
      const hr = await prisma.user.findUnique({
        where: { email: SEED_HR_EMAIL.toLowerCase() },
      });
      expect(hr).not.toBeNull();
      expect(hr.role).toBe('HR');
    });

    it('stores admin password as a valid bcrypt hash', async () => {
      runSeed();
      const admin = await prisma.user.findUnique({
        where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      });
      const verified = await bcrypt.compare(SEED_ADMIN_PASSWORD, admin.passwordHash);
      expect(verified).toBe(true);
    });

    it('stores HR password as a valid bcrypt hash', async () => {
      runSeed();
      const hr = await prisma.user.findUnique({
        where: { email: SEED_HR_EMAIL.toLowerCase() },
      });
      const verified = await bcrypt.compare(SEED_HR_PASSWORD, hr.passwordHash);
      expect(verified).toBe(true);
    });

    it('stores emails in lowercase', async () => {
      runSeed();
      const users = await prisma.user.findMany({ select: { email: true } });
      for (const user of users) {
        expect(user.email).toBe(user.email.toLowerCase());
      }
    });

    it('does not store plaintext passwords', async () => {
      runSeed();
      const admin = await prisma.user.findUnique({
        where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      });
      expect(admin.passwordHash).not.toBe(SEED_ADMIN_PASSWORD);
      expect(admin.passwordHash).toMatch(/^\$2[aby]\$\d+\$/); // bcrypt format
    });
  });

  // -------------------------------------------------------------------------
  // Idempotency — running twice creates no duplicates
  // -------------------------------------------------------------------------
  describe('idempotency', () => {
    it('running seed twice does not create duplicate users', async () => {
      runSeed();
      runSeed(); // second run
      const count = await prisma.user.count();
      expect(count).toBe(2);
    });

    it('running seed twice does not create duplicate departments', async () => {
      runSeed();
      runSeed();
      const count = await prisma.department.count();
      expect(count).toBe(4);
    });

    it('running seed twice does not create duplicate employees', async () => {
      runSeed();
      runSeed();
      const count = await prisma.employee.count();
      expect(count).toBe(12);
    });

    it('existing user data is not overwritten on second run', async () => {
      runSeed();
      const before = await prisma.user.findUnique({
        where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      });

      runSeed();

      const after = await prisma.user.findUnique({
        where: { email: SEED_ADMIN_EMAIL.toLowerCase() },
      });
      expect(after.id).toBe(before.id);
    });
  });

  // -------------------------------------------------------------------------
  // Department names are unique case-insensitively (Feature 06, spec section 7)
  // -------------------------------------------------------------------------
  describe('departments that differ from the seed only in letter case', () => {
    it('re-runs after a case-only rename without duplicating or renaming it back', async () => {
      runSeed();
      const seeded = await prisma.department.findUnique({ where: { name: 'Engineering' } });
      const renamed = await prisma.department.update({
        where: { id: seeded.id },
        data: { name: 'ENGINEERING', description: 'Edited after seeding' },
      });

      expect(() => runSeed()).not.toThrow();

      expect(await prisma.department.count()).toBe(4);
      expect(await prisma.department.findUnique({ where: { id: seeded.id } })).toEqual(renamed);
    });

    it('reuses an existing differently cased department for its seed employees', async () => {
      const existing = await prisma.department.create({
        data: { name: 'finance', description: 'Created before seeding' },
      });

      expect(() => runSeed()).not.toThrow();

      expect(await prisma.department.count()).toBe(4);
      expect(await prisma.department.findUnique({ where: { id: existing.id } })).toEqual(existing);
      const accountant = await prisma.employee.findUnique({ where: { employeeCode: 'EMP008' } });
      expect(accountant.departmentId).toBe(existing.id);
    });
  });

  // -------------------------------------------------------------------------
  // Employee and department data integrity
  // -------------------------------------------------------------------------
  describe('employee and department data', () => {
    it('all employees belong to an existing department', async () => {
      runSeed();
      const employees = await prisma.employee.findMany({
        include: { department: true },
      });
      for (const emp of employees) {
        expect(emp.department).not.toBeNull();
      }
    });

    it('all employee emails are lowercase', async () => {
      runSeed();
      const employees = await prisma.employee.findMany({ select: { email: true } });
      for (const emp of employees) {
        expect(emp.email).toBe(emp.email.toLowerCase());
      }
    });

    it('all employee emails use example.com domain (no real personal data)', async () => {
      runSeed();
      const employees = await prisma.employee.findMany({ select: { email: true } });
      for (const emp of employees) {
        expect(emp.email).toMatch(/@example\.com$/);
      }
    });

    it('employees have mixed ACTIVE and INACTIVE statuses', async () => {
      runSeed();
      const activeCount = await prisma.employee.count({ where: { status: 'ACTIVE' } });
      const inactiveCount = await prisma.employee.count({ where: { status: 'INACTIVE' } });
      expect(activeCount).toBeGreaterThan(0);
      expect(inactiveCount).toBeGreaterThan(0);
    });
  });

  // -------------------------------------------------------------------------
  // DB isolation helper (AC14)
  // -------------------------------------------------------------------------
  describe('resetDb clears all tables (AC14)', () => {
    it('resets users to 0', async () => {
      runSeed();
      await resetDb();
      expect(await prisma.user.count()).toBe(0);
    });

    it('resets departments to 0', async () => {
      runSeed();
      await resetDb();
      expect(await prisma.department.count()).toBe(0);
    });

    it('resets employees to 0', async () => {
      runSeed();
      await resetDb();
      expect(await prisma.employee.count()).toBe(0);
    });

    it('resets audit_logs to 0', async () => {
      runSeed();
      // Create an audit log to verify it gets cleared
      const user = await prisma.user.findFirst();
      if (user) {
        await prisma.auditLog.create({
          data: {
            userId: user.id,
            action: 'TEST',
            entityType: 'User',
            entityId: user.id,
          },
        });
      }
      await resetDb();
      expect(await prisma.auditLog.count()).toBe(0);
    });

    it('records created in a previous test are absent after resetDb', async () => {
      // This test relies on beforeEach(resetDb) already having run
      const count = await prisma.user.count();
      expect(count).toBe(0);
    });
  });
});
