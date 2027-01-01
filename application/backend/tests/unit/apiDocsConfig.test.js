import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * Configuration rules of Feature 11: API_DOCS_ENABLED and the settings that are
 * unsafe in production. Same isolation pattern as authConfig.test.js.
 */
describe('Feature 11 configuration', () => {
  const VALID_SECRET = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6';
  const DB_PASSWORD = 'synthetic-db-pass-7';
  const CONFIG_KEYS = [
    'NODE_ENV',
    'LOG_LEVEL',
    'CORS_ORIGINS',
    'CORS_CREDENTIALS',
    'TRUST_PROXY',
    'COOKIE_SECURE',
    'API_DOCS_ENABLED',
    'DATABASE_URL',
    'JWT_ACCESS_SECRET',
  ];

  let savedEnv = {};

  beforeEach(() => {
    savedEnv = {};
    for (const key of CONFIG_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    process.env.DATABASE_URL = `postgresql://app:${DB_PASSWORD}@localhost:5432/emp_dev_test`;
    process.env.JWT_ACCESS_SECRET = VALID_SECRET;
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
  });

  afterEach(() => {
    vi.doUnmock('dotenv');
    vi.restoreAllMocks();
    for (const key of CONFIG_KEYS) {
      if (savedEnv[key] !== undefined) process.env[key] = savedEnv[key];
      else delete process.env[key];
    }
  });

  async function load(env = {}) {
    Object.assign(process.env, env);
    const { default: config } = await import('../../src/config/index.js');
    return config;
  }

  /** Loads the configuration, expecting startup to abort; returns the printed message. */
  async function loadRejected(env) {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const print = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(load(env)).rejects.toThrow();

    expect(exit).toHaveBeenCalledWith(1);
    const message = print.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(message).toContain('Configuration error');
    expect(message).not.toContain(VALID_SECRET);
    expect(message).not.toContain(DB_PASSWORD);
    return message;
  }

  describe('API_DOCS_ENABLED', () => {
    it.each(['development', 'test'])('is true by default in %s', async (nodeEnv) => {
      expect((await load({ NODE_ENV: nodeEnv })).API_DOCS_ENABLED).toBe(true);
    });

    it('is true when NODE_ENV is unset', async () => {
      expect((await load()).API_DOCS_ENABLED).toBe(true);
    });

    it('is false by default in production', async () => {
      expect((await load({ NODE_ENV: 'production' })).API_DOCS_ENABLED).toBe(false);
    });

    it.each([
      ['development', 'true', true],
      ['development', 'false', false],
      ['test', 'true', true],
      ['test', 'false', false],
      ['production', 'true', true],
      ['production', 'false', false],
    ])('in %s, "%s" gives the boolean %s', async (nodeEnv, value, expected) => {
      const config = await load({ NODE_ENV: nodeEnv, API_DOCS_ENABLED: value });

      expect(config.API_DOCS_ENABLED).toBe(expected);
    });

    it.each(['yes', 'no', '1', '0', 'TRUE', 'False', ' true', ''])(
      'aborts startup for "%s"',
      async (value) => {
        const message = await loadRejected({ API_DOCS_ENABLED: value });

        expect(message).toContain('API_DOCS_ENABLED');
      },
    );
  });

  describe('unsafe production settings', () => {
    const production = (env = {}) => ({ NODE_ENV: 'production', ...env });

    it('aborts startup for COOKIE_SECURE=false', async () => {
      const message = await loadRejected(production({ COOKIE_SECURE: 'false' }));

      expect(message).toContain('COOKIE_SECURE');
    });

    it('aborts startup for TRUST_PROXY=true', async () => {
      const message = await loadRejected(production({ TRUST_PROXY: 'true' }));

      expect(message).toContain('TRUST_PROXY');
    });

    it.each(['TRUE', 'yes', '0', ''])(
      'never runs with insecure cookies for COOKIE_SECURE="%s"',
      async (value) => {
        vi.spyOn(process, 'exit').mockImplementation(() => {
          throw new Error('process.exit called');
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});

        // Either startup aborts or the cookies stay Secure.
        const outcome = await load(production({ COOKIE_SECURE: value })).then(
          (config) => config.COOKIE_SECURE,
          () => 'aborted',
        );

        expect([true, 'aborted']).toContain(outcome);
      },
    );

    it('keeps cookies Secure when COOKIE_SECURE is unset', async () => {
      expect((await load(production())).COOKIE_SECURE).toBe(true);
    });

    it('accepts COOKIE_SECURE=true', async () => {
      expect((await load(production({ COOKIE_SECURE: 'true' }))).COOKIE_SECURE).toBe(true);
    });

    it.each(['false', '1', '2'])('accepts TRUST_PROXY=%s', async (value) => {
      expect((await load(production({ TRUST_PROXY: value }))).TRUST_PROXY).toBe(value);
    });

    it.each(['0', '3', '4', '5'])('accepts TRUST_PROXY=%s, within the limit', async (value) => {
      expect((await load(production({ TRUST_PROXY: value }))).TRUST_PROXY).toBe(value);
    });

    // A hop count larger than the real proxy chain lets clients spoof their address.
    it.each(['6', '10', '1000'])(
      'aborts startup for TRUST_PROXY=%s, above 5 hops',
      async (value) => {
        const message = await loadRejected(production({ TRUST_PROXY: value }));

        expect(message).toContain('TRUST_PROXY');
      },
    );
  });

  describe.each(['development', 'test'])('%s stays permissive', (nodeEnv) => {
    it('accepts COOKIE_SECURE=false and TRUST_PROXY=true', async () => {
      const config = await load({
        NODE_ENV: nodeEnv,
        COOKIE_SECURE: 'false',
        TRUST_PROXY: 'true',
      });

      expect(config.COOKIE_SECURE).toBe(false);
      expect(config.TRUST_PROXY).toBe('true');
    });

    it.each(['6', '10'])('accepts TRUST_PROXY=%s, above the production limit', async (value) => {
      const config = await load({ NODE_ENV: nodeEnv, TRUST_PROXY: value });

      expect(config.TRUST_PROXY).toBe(value);
    });
  });
});
