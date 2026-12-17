import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Config module tests for DATABASE_URL and BCRYPT_ROUNDS (AC8, AC9).
 *
 * Follows the same pattern as config.test.js: each test dynamically imports
 * the config module after resetting the registry. All relevant env vars are
 * saved and deleted in beforeEach so every test starts from a clean slate.
 * vi.doMock('dotenv') prevents any real .env file from loading.
 */
describe('config: DATABASE_URL and BCRYPT_ROUNDS (AC8, AC9)', () => {
  const CONFIG_KEYS = [
    'PORT',
    'NODE_ENV',
    'LOG_LEVEL',
    'CORS_ORIGINS',
    'CORS_CREDENTIALS',
    'TRUST_PROXY',
    'BODY_LIMIT',
    'SHUTDOWN_TIMEOUT_MS',
    'DATABASE_URL',
    'BCRYPT_ROUNDS',
  ];

  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    CONFIG_KEYS.forEach((key) => {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    });
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
    // Set a valid DATABASE_URL baseline for most tests; override per test as needed
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
  });

  afterEach(() => {
    vi.doUnmock('dotenv');
    CONFIG_KEYS.forEach((key) => {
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
  // DATABASE_URL — required and must be a PostgreSQL URL (AC8)
  // ---------------------------------------------------------------------------
  describe('DATABASE_URL required (AC8)', () => {
    it('exits with code 1 when DATABASE_URL is absent', async () => {
      delete process.env.DATABASE_URL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('logs "Configuration error" when DATABASE_URL is absent', async () => {
      delete process.env.DATABASE_URL;
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Configuration error'));
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('exits with code 1 when DATABASE_URL is not a PostgreSQL URL', async () => {
      process.env.DATABASE_URL = 'mysql://user:pass@localhost:3306/db';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('exits with code 1 for an empty DATABASE_URL string', async () => {
      process.env.DATABASE_URL = '';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('accepts a postgresql:// URL in development', async () => {
      process.env.NODE_ENV = 'development';
      process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/emp_dev';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.DATABASE_URL).toBe('postgresql://user:pass@localhost:5432/emp_dev');
    });

    it('accepts a postgres:// URL in development', async () => {
      process.env.NODE_ENV = 'development';
      process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/emp_dev';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.DATABASE_URL).toBe('postgres://user:pass@localhost:5432/emp_dev');
    });

    it('does not echo the malformed DATABASE_URL value in the error message (AC8)', async () => {
      process.env.DATABASE_URL = 'mysql://secret-creds:s3cr3t@db-host/mydb';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).not.toContain('secret-creds');
        expect(errorOutput).not.toContain('s3cr3t');
        expect(errorOutput).not.toContain('mysql://');
        expect(errorOutput).toContain('Configuration error');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // Test-DB guard: NODE_ENV=test requires DB name ending with _test (AC9)
  // ---------------------------------------------------------------------------
  describe('test-DB guard (AC9)', () => {
    it('exits with code 1 in test mode when DB name does not end with _test', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('error message mentions "_test" requirement', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).toContain('_test');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('error message does not contain "startup aborted" less the word "aborted"', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).toContain('aborted');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('succeeds in test mode when DB name ends with _test', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev_test';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.NODE_ENV).toBe('test');
      expect(config.DATABASE_URL).toBe(
        'postgresql://postgres:postgres@localhost:5432/emp_dev_test',
      );
    });

    it('does not apply the _test guard in development mode', async () => {
      process.env.NODE_ENV = 'development';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.NODE_ENV).toBe('development');
    });

    it('does not apply the _test guard in production mode', async () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = 'postgresql://user:pass@rds-host:5432/emp_prod';
      // No CORS wildcard issue here, just checking guard doesn't apply
      const { default: config } = await import('../../src/config/index.js');
      expect(config.NODE_ENV).toBe('production');
    });

    it('does not leak DB credentials in the guard error message', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://admin:super-secret-password@localhost:5432/emp_dev';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).not.toContain('super-secret-password');
        expect(errorOutput).not.toContain('admin:super-secret-password');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('shows the actual (safe) DB name in the guard error message', async () => {
      process.env.NODE_ENV = 'test';
      process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        // DB name (not credentials) may appear for diagnostics
        expect(errorOutput).toContain('emp_dev');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });

  // ---------------------------------------------------------------------------
  // BCRYPT_ROUNDS — optional, default 12, valid range 10–15
  // ---------------------------------------------------------------------------
  describe('BCRYPT_ROUNDS', () => {
    it('defaults to 12 when BCRYPT_ROUNDS is not set', async () => {
      process.env.NODE_ENV = 'development';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.BCRYPT_ROUNDS).toBe(12);
    });

    it('accepts 10 (minimum)', async () => {
      process.env.NODE_ENV = 'development';
      process.env.BCRYPT_ROUNDS = '10';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.BCRYPT_ROUNDS).toBe(10);
    });

    it('accepts 15 (maximum)', async () => {
      process.env.NODE_ENV = 'development';
      process.env.BCRYPT_ROUNDS = '15';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.BCRYPT_ROUNDS).toBe(15);
    });

    it('exits with code 1 when BCRYPT_ROUNDS is 9 (below minimum)', async () => {
      process.env.NODE_ENV = 'development';
      process.env.BCRYPT_ROUNDS = '9';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Configuration error'));
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('exits with code 1 when BCRYPT_ROUNDS is 16 (above maximum)', async () => {
      process.env.NODE_ENV = 'development';
      process.env.BCRYPT_ROUNDS = '16';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Configuration error'));
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });

    it('exits with code 1 when BCRYPT_ROUNDS is not a number', async () => {
      process.env.NODE_ENV = 'development';
      process.env.BCRYPT_ROUNDS = 'twelve';
      const { exitSpy, consoleSpy } = setupExitSpies();
      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        expect(exitSpy).toHaveBeenCalledWith(1);
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });
});
