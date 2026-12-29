import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Auth configuration tests (AC1, spec section 7).
 *
 * Follows the same pattern as tests/unit/config.test.js: env vars are saved
 * and deleted before each test, dotenv is mocked so no real .env file loads,
 * and the config module is re-imported fresh per test via vi.resetModules().
 *
 * ASSUMPTION (flagged for the implementer): the spec requires a "placeholder
 * value from .env.example" to be rejected, but does not fix that literal
 * string. This file assumes the implementer's .env.example placeholder for
 * JWT_ACCESS_SECRET is exactly the PLACEHOLDER_SECRET constant below. If the
 * implementation uses a different literal, this test's placeholder-specific
 * assertions must be updated to match — confirm with the spec owner.
 */
describe('auth config (AC1)', () => {
  // Known-good 32+ byte secret, distinct from the placeholder below.
  const VALID_SECRET = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6';
  // Long enough to pass the length check but recognizable as a stock placeholder.
  const PLACEHOLDER_SECRET =
    'REPLACE_WITH_YOUR_OWN_SECRET_REPLACE_WITH_YOUR_OWN_SECRET_VALUE';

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
    'JWT_ACCESS_SECRET',
    'JWT_ISSUER',
    'JWT_AUDIENCE',
    'ACCESS_TOKEN_TTL',
    'REFRESH_TOKEN_TTL_DAYS',
    'ACCESS_COOKIE_NAME',
    'REFRESH_COOKIE_NAME',
    'COOKIE_SECURE',
    'COOKIE_SAME_SITE',
  ];

  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    CONFIG_KEYS.forEach((key) => {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    });
    process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/emp_dev_test';
    // Valid baseline so tests that only care about one field don't fail elsewhere.
    process.env.JWT_ACCESS_SECRET = VALID_SECRET;
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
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

  async function expectRejected(errorSubstringOptional) {
    const { exitSpy, consoleSpy } = setupExitSpies();
    try {
      await expect(import('../../src/config/index.js')).rejects.toThrow();
      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('Configuration error'));
      if (errorSubstringOptional) {
        const output = consoleSpy.mock.calls[0][0];
        expect(output).toEqual(expect.stringContaining(errorSubstringOptional));
      }
      return consoleSpy.mock.calls[0][0];
    } finally {
      exitSpy.mockRestore();
      consoleSpy.mockRestore();
    }
  }

  // ---------------------------------------------------------------------
  // JWT_ACCESS_SECRET
  // ---------------------------------------------------------------------
  describe('JWT_ACCESS_SECRET', () => {
    it('rejects a missing secret', async () => {
      delete process.env.JWT_ACCESS_SECRET;
      await expectRejected();
    });

    it('rejects a secret shorter than 32 bytes', async () => {
      process.env.JWT_ACCESS_SECRET = 'too-short-secret';
      await expectRejected();
    });

    it('rejects the known placeholder value even though it is long enough', async () => {
      process.env.JWT_ACCESS_SECRET = PLACEHOLDER_SECRET;
      await expectRejected();
    });

    it('accepts a valid 32+ byte, non-placeholder secret', async () => {
      process.env.JWT_ACCESS_SECRET = VALID_SECRET;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.JWT_ACCESS_SECRET).toBe(VALID_SECRET);
    });

    it('never includes the secret value in a rejection message', async () => {
      process.env.JWT_ACCESS_SECRET = 'too-short-secret';
      const output = await expectRejected();
      expect(output).not.toContain('too-short-secret');
    });
  });

  // ---------------------------------------------------------------------
  // JWT_ISSUER / JWT_AUDIENCE
  // ---------------------------------------------------------------------
  describe('JWT_ISSUER and JWT_AUDIENCE', () => {
    it('defaults JWT_ISSUER to "employee-platform-api"', async () => {
      delete process.env.JWT_ISSUER;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.JWT_ISSUER).toBe('employee-platform-api');
    });

    it('defaults JWT_AUDIENCE to "employee-platform-web"', async () => {
      delete process.env.JWT_AUDIENCE;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.JWT_AUDIENCE).toBe('employee-platform-web');
    });

    it('rejects an empty JWT_ISSUER', async () => {
      process.env.JWT_ISSUER = '';
      await expectRejected();
    });

    it('rejects an empty JWT_AUDIENCE', async () => {
      process.env.JWT_AUDIENCE = '';
      await expectRejected();
    });

    it('accepts explicit non-empty overrides', async () => {
      process.env.JWT_ISSUER = 'custom-issuer';
      process.env.JWT_AUDIENCE = 'custom-audience';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.JWT_ISSUER).toBe('custom-issuer');
      expect(config.JWT_AUDIENCE).toBe('custom-audience');
    });
  });

  // ---------------------------------------------------------------------
  // ACCESS_TOKEN_TTL
  // ---------------------------------------------------------------------
  describe('ACCESS_TOKEN_TTL', () => {
    it('defaults to "15m"', async () => {
      delete process.env.ACCESS_TOKEN_TTL;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_TOKEN_TTL).toBe('15m');
    });

    it('accepts the lower bound "1m"', async () => {
      process.env.ACCESS_TOKEN_TTL = '1m';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_TOKEN_TTL).toBe('1m');
    });

    it('accepts the lower bound expressed in seconds "60s"', async () => {
      process.env.ACCESS_TOKEN_TTL = '60s';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_TOKEN_TTL).toBe('60s');
    });

    it('accepts the upper bound "1h"', async () => {
      process.env.ACCESS_TOKEN_TTL = '1h';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_TOKEN_TTL).toBe('1h');
    });

    it('rejects a value below the 1-minute floor ("30s")', async () => {
      process.env.ACCESS_TOKEN_TTL = '30s';
      await expectRejected();
    });

    it('rejects a value above the 1-hour ceiling ("2h")', async () => {
      process.env.ACCESS_TOKEN_TTL = '2h';
      await expectRejected();
    });

    it('rejects a value with no unit suffix ("15")', async () => {
      process.env.ACCESS_TOKEN_TTL = '15';
      await expectRejected();
    });

    it('rejects a value with an invalid unit ("15x")', async () => {
      process.env.ACCESS_TOKEN_TTL = '15x';
      await expectRejected();
    });
  });

  // ---------------------------------------------------------------------
  // REFRESH_TOKEN_TTL_DAYS
  // ---------------------------------------------------------------------
  describe('REFRESH_TOKEN_TTL_DAYS', () => {
    it('defaults to 7', async () => {
      delete process.env.REFRESH_TOKEN_TTL_DAYS;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    });

    it('accepts the lower bound 1', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = '1';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.REFRESH_TOKEN_TTL_DAYS).toBe(1);
    });

    it('accepts the upper bound 30', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = '30';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    });

    it('rejects 0', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = '0';
      await expectRejected();
    });

    it('rejects 31', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = '31';
      await expectRejected();
    });

    it('rejects a non-numeric value', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = 'abc';
      await expectRejected();
    });

    it('rejects a non-integer value', async () => {
      process.env.REFRESH_TOKEN_TTL_DAYS = '2.5';
      await expectRejected();
    });
  });

  // ---------------------------------------------------------------------
  // Cookie names
  // ---------------------------------------------------------------------
  describe('ACCESS_COOKIE_NAME and REFRESH_COOKIE_NAME', () => {
    it('defaults ACCESS_COOKIE_NAME to "accessToken"', async () => {
      delete process.env.ACCESS_COOKIE_NAME;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_COOKIE_NAME).toBe('accessToken');
    });

    it('defaults REFRESH_COOKIE_NAME to "refreshToken"', async () => {
      delete process.env.REFRESH_COOKIE_NAME;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.REFRESH_COOKIE_NAME).toBe('refreshToken');
    });

    it('accepts explicit overrides', async () => {
      process.env.ACCESS_COOKIE_NAME = 'custom_access';
      process.env.REFRESH_COOKIE_NAME = 'custom_refresh';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.ACCESS_COOKIE_NAME).toBe('custom_access');
      expect(config.REFRESH_COOKIE_NAME).toBe('custom_refresh');
    });
  });

  // ---------------------------------------------------------------------
  // COOKIE_SECURE
  // ---------------------------------------------------------------------
  describe('COOKIE_SECURE', () => {
    it('defaults to true in production', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.COOKIE_SECURE;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SECURE).toBe(true);
    });

    it('defaults to false outside production', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.COOKIE_SECURE;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SECURE).toBe(false);
    });

    it('defaults to false in test', async () => {
      process.env.NODE_ENV = 'test';
      delete process.env.COOKIE_SECURE;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SECURE).toBe(false);
    });

    it('respects an explicit override in development', async () => {
      process.env.NODE_ENV = 'development';
      process.env.COOKIE_SECURE = 'true';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SECURE).toBe(true);
    });
  });

  // ---------------------------------------------------------------------
  // COOKIE_SAME_SITE
  // ---------------------------------------------------------------------
  describe('COOKIE_SAME_SITE', () => {
    it('defaults to "strict"', async () => {
      delete process.env.COOKIE_SAME_SITE;
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SAME_SITE).toBe('strict');
    });

    it('accepts "lax"', async () => {
      process.env.COOKIE_SAME_SITE = 'lax';
      const { default: config } = await import('../../src/config/index.js');
      expect(config.COOKIE_SAME_SITE).toBe('lax');
    });

    it('rejects "none"', async () => {
      process.env.COOKIE_SAME_SITE = 'none';
      await expectRejected();
    });

    it('rejects an arbitrary invalid value', async () => {
      process.env.COOKIE_SAME_SITE = 'invalid-value';
      await expectRejected();
    });
  });

  // ---------------------------------------------------------------------
  // Frozen config still applies to the extended object
  // ---------------------------------------------------------------------
  describe('frozen config object', () => {
    it('includes the auth settings and remains frozen', async () => {
      const { default: config } = await import('../../src/config/index.js');
      expect(Object.isFrozen(config)).toBe(true);
      expect(config).toHaveProperty('JWT_ACCESS_SECRET');
      expect(config).toHaveProperty('ACCESS_TOKEN_TTL');
      expect(config).toHaveProperty('COOKIE_SAME_SITE');
    });
  });
});
