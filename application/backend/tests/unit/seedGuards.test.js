import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Unit tests for seed guards (AC13).
 *
 * Tests that the seed script refuses to run in production and when SEED_*
 * environment variables are missing. These guards execute at module load time
 * (top-level code) before any database operations, so we use dynamic imports
 * with process.exit mocked to throw.
 *
 * PrismaClient and bcryptjs are mocked to prevent any real DB connections or
 * slow hashing during the guard tests.
 */
describe('seed guards (AC13)', () => {
  const SEED_VARS = [
    'SEED_ADMIN_EMAIL',
    'SEED_ADMIN_PASSWORD',
    'SEED_HR_EMAIL',
    'SEED_HR_PASSWORD',
  ];

  const VALID_SEED_ENV = {
    SEED_ADMIN_EMAIL: 'admin@example.com',
    SEED_ADMIN_PASSWORD: 'AdminPass1!',
    SEED_HR_EMAIL: 'hr@example.com',
    SEED_HR_PASSWORD: 'HrPass1!',
  };

  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    [...SEED_VARS, 'NODE_ENV', 'DATABASE_URL'].forEach((key) => {
      savedEnv[key] = process.env[key];
    });

    // Set a valid baseline for most tests
    process.env.NODE_ENV = 'development';
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
    Object.entries(VALID_SEED_ENV).forEach(([k, v]) => {
      process.env[k] = v;
    });

    vi.resetModules();

    // Mock @prisma/client to prevent real DB connections
    vi.doMock('@prisma/client', () => ({
      PrismaClient: vi.fn().mockImplementation(() => ({
        user: {
          upsert: vi.fn().mockResolvedValue({ id: 'user-1', email: 'admin@example.com' }),
        },
        department: { upsert: vi.fn().mockResolvedValue({ id: 'dept-1', name: 'Eng' }) },
        employee: { upsert: vi.fn().mockResolvedValue({ id: 'emp-1' }) },
        $disconnect: vi.fn().mockResolvedValue(undefined),
      })),
    }));

    // Mock bcryptjs to avoid slow hashing
    vi.doMock('bcryptjs', () => ({
      default: { hash: vi.fn().mockResolvedValue('$2b$10$hashed') },
    }));
  });

  afterEach(() => {
    vi.doUnmock('@prisma/client');
    vi.doUnmock('bcryptjs');
    [...SEED_VARS, 'NODE_ENV', 'DATABASE_URL'].forEach((key) => {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      } else {
        delete process.env[key];
      }
    });
  });

  function setupExitSpies() {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    return { exitSpy, consoleSpy };
  }

  // ---------------------------------------------------------------------------
  // Production guard
  // ---------------------------------------------------------------------------
  describe('production guard', () => {
    it('calls process.exit(1) when NODE_ENV is production', async () => {
      process.env.NODE_ENV = 'production';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('logs a message mentioning "production" when refusing', async () => {
      process.env.NODE_ENV = 'production';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput.toLowerCase()).toContain('production');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('refuses before creating a PrismaClient in production', async () => {
      process.env.NODE_ENV = 'production';
      const { exitSpy, consoleSpy } = setupExitSpies();
      // Re-mock to track PrismaClient instantiation
      const prismaConstructorSpy = vi.fn();
      vi.doMock('@prisma/client', () => ({
        PrismaClient: prismaConstructorSpy,
      }));
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(prismaConstructorSpy).not.toHaveBeenCalled();
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Missing SEED_* variable guards
  // ---------------------------------------------------------------------------
  describe('missing SEED_* variable guard', () => {
    it('calls process.exit(1) when SEED_ADMIN_EMAIL is missing', async () => {
      delete process.env.SEED_ADMIN_EMAIL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('calls process.exit(1) when SEED_ADMIN_PASSWORD is missing', async () => {
      delete process.env.SEED_ADMIN_PASSWORD;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('calls process.exit(1) when SEED_HR_EMAIL is missing', async () => {
      delete process.env.SEED_HR_EMAIL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('calls process.exit(1) when SEED_HR_PASSWORD is missing', async () => {
      delete process.env.SEED_HR_PASSWORD;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('calls process.exit(1) when all SEED_* vars are missing', async () => {
      SEED_VARS.forEach((v) => delete process.env[v]);
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('error message names the specific missing variable', async () => {
      delete process.env.SEED_ADMIN_EMAIL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).toContain('SEED_ADMIN_EMAIL');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('error message names all missing variables when multiple are absent', async () => {
      delete process.env.SEED_ADMIN_EMAIL;
      delete process.env.SEED_HR_PASSWORD;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).toContain('SEED_ADMIN_EMAIL');
        expect(errorOutput).toContain('SEED_HR_PASSWORD');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('error message does not leak any SEED_* value', async () => {
      delete process.env.SEED_ADMIN_EMAIL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../prisma/seed.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).not.toContain('admin@example.com');
        expect(errorOutput).not.toContain('AdminPass1!');
        expect(errorOutput).not.toContain('hr@example.com');
        expect(errorOutput).not.toContain('HrPass1!');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });
});
