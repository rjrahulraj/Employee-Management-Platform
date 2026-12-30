import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Config module tests (AC4, AC5).
 *
 * Each test dynamically imports the config module after resetting the module
 * registry. All config env vars are saved and deleted in beforeEach so every
 * test starts with a clean, deterministic baseline (no inherited system env).
 * vi.doMock('dotenv') prevents any real .env file from loading.
 */
describe('config (AC4, AC5)', () => {
  const CONFIG_KEYS = [
    'PORT',
    'NODE_ENV',
    'LOG_LEVEL',
    'CORS_ORIGINS',
    'CORS_CREDENTIALS',
    'TRUST_PROXY',
    'BODY_LIMIT',
    'SHUTDOWN_TIMEOUT_MS',
    // DATABASE_URL is required since spec 02; include it so tests can control it cleanly
    'DATABASE_URL',
    'BCRYPT_ROUNDS',
  ];

  let savedEnv = {};

  beforeEach(() => {
    // Save every config env var, then delete it so tests start from a clean slate
    savedEnv = {};
    CONFIG_KEYS.forEach((key) => {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    });
    // DATABASE_URL is required since spec 02. Set a valid test-DB default so
    // existing tests that don't explicitly set DATABASE_URL still load the config.
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev_test';
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
  });

  afterEach(() => {
    vi.doUnmock('dotenv');
    // Restore every saved env var to its pre-test value
    CONFIG_KEYS.forEach((key) => {
      if (savedEnv[key] !== undefined) {
        process.env[key] = savedEnv[key];
      } else {
        delete process.env[key];
      }
    });
  });

  /**
   * Spies that cause process.exit to throw so we can intercept it in tests.
   * Always call mockRestore() in a finally block after using this.
   */
  function setupExitSpies() {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    return { exitSpy, consoleSpy };
  }

  describe('default values (AC5)', () => {
    it('defaults PORT to 3000', async () => {
      // PORT is absent (deleted in beforeEach) → Zod default applies
      const { default: config } = await import('../../src/config/index.js');

      expect(config.PORT).toBe(3000);
    });

    it('defaults BODY_LIMIT to "100kb"', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(config.BODY_LIMIT).toBe('100kb');
    });

    it('defaults SHUTDOWN_TIMEOUT_MS to 10000', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(config.SHUTDOWN_TIMEOUT_MS).toBe(10000);
    });

    it('defaults CORS_ORIGINS to an empty array', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(config.CORS_ORIGINS).toEqual([]);
    });

    it('defaults CORS_CREDENTIALS to false', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(config.CORS_CREDENTIALS).toBe(false);
    });

    it('defaults TRUST_PROXY to "false"', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(config.TRUST_PROXY).toBe('false');
    });

    it('defaults NODE_ENV to "development" when unset', async () => {
      // NODE_ENV is absent (deleted in beforeEach) → Zod enum default applies
      const { default: config } = await import('../../src/config/index.js');

      expect(config.NODE_ENV).toBe('development');
    });
  });

  describe('LOG_LEVEL derivation', () => {
    it('defaults LOG_LEVEL to "silent" when NODE_ENV is "test"', async () => {
      process.env.NODE_ENV = 'test';
      const { default: config } = await import('../../src/config/index.js');

      expect(config.LOG_LEVEL).toBe('silent');
    });

    it('defaults LOG_LEVEL to "info" when NODE_ENV is "development"', async () => {
      process.env.NODE_ENV = 'development';
      const { default: config } = await import('../../src/config/index.js');

      expect(config.LOG_LEVEL).toBe('info');
    });

    it('respects an explicit LOG_LEVEL override', async () => {
      process.env.NODE_ENV = 'development';
      process.env.LOG_LEVEL = 'debug';
      const { default: config } = await import('../../src/config/index.js');

      expect(config.LOG_LEVEL).toBe('debug');
    });
  });

  describe('CORS_ORIGINS parsing', () => {
    it('parses a comma-separated list of origins into an array', async () => {
      process.env.NODE_ENV = 'test';
      process.env.CORS_ORIGINS = 'http://localhost:3001,http://localhost:3002';
      const { default: config } = await import('../../src/config/index.js');

      expect(config.CORS_ORIGINS).toEqual(['http://localhost:3001', 'http://localhost:3002']);
    });

    it('trims whitespace from each origin', async () => {
      process.env.NODE_ENV = 'test';
      process.env.CORS_ORIGINS = ' http://a.example.com , http://b.example.com ';
      const { default: config } = await import('../../src/config/index.js');

      expect(config.CORS_ORIGINS).toEqual(['http://a.example.com', 'http://b.example.com']);
    });
  });

  describe('frozen config object (AC5)', () => {
    it('exports a frozen config object', async () => {
      const { default: config } = await import('../../src/config/index.js');

      expect(Object.isFrozen(config)).toBe(true);
    });

    it('mutation of a frozen property has no effect', async () => {
      const { default: config } = await import('../../src/config/index.js');

      let threw = false;
      try {
        // ESM strict mode: assigning to frozen object throws TypeError
        config.PORT = 9999;
      } catch {
        threw = true;
      }

      // Property must remain unchanged regardless of whether a throw occurred
      expect(config.PORT).toBe(3000);
      if (!threw) {
        expect(config.PORT).toBe(3000);
      }
    });
  });

  describe('TRUST_PROXY accepts a boolean or a hop count (spec 01)', () => {
    it.each(['true', 'false', '0', '1', '2', '10'])('accepts "%s"', async (value) => {
      process.env.TRUST_PROXY = value;

      const { default: config } = await import('../../src/config/index.js');

      expect(String(config.TRUST_PROXY)).toBe(value);
    });

    it.each(['yes', 'loopback', '-1', '1.5'])('exits with code 1 for "%s"', async (value) => {
      process.env.TRUST_PROXY = value;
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
  });

  describe('invalid configuration causes process.exit(1) (AC4)', () => {
    it('exits with code 1 and logs "Configuration error" for an invalid PORT', async () => {
      process.env.PORT = 'abc';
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

    it('exits with code 1 for a PORT out of valid range (99999)', async () => {
      process.env.PORT = '99999';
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

    it('exits with code 1 for an invalid NODE_ENV value', async () => {
      process.env.NODE_ENV = 'staging';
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

    it('exits with code 1 when CORS_ORIGINS=* is used in production', async () => {
      process.env.NODE_ENV = 'production';
      process.env.CORS_ORIGINS = '*';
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

    it('does not print the invalid input value in the error message (no secret leakage)', async () => {
      // Port value looks like a "secret" to simulate no-leak behaviour
      process.env.PORT = 'super-secret-value';
      const { exitSpy, consoleSpy } = setupExitSpies();

      try {
        await expect(import('../../src/config/index.js')).rejects.toThrow();
        const errorOutput = consoleSpy.mock.calls[0][0];
        expect(errorOutput).not.toContain('super-secret-value');
        expect(errorOutput).toContain('Configuration error');
      } finally {
        exitSpy.mockRestore();
        consoleSpy.mockRestore();
      }
    });
  });
});
