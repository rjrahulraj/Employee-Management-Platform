import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** Rate-limit settings exposed by src/config (Feature 04: FR11). */
describe('auth rate-limit config', () => {
  const KEYS = ['AUTH_RATE_LIMIT_WINDOW_MINUTES', 'LOGIN_RATE_LIMIT_MAX', 'REFRESH_RATE_LIMIT_MAX'];
  let saved;

  beforeEach(() => {
    saved = {};
    for (const key of KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
  });

  afterEach(() => {
    vi.doUnmock('dotenv');
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  const loadConfig = async () => (await import('../../src/config/index.js')).default;

  it('defaults to a 15-minute window, 10 logins and 30 refreshes', async () => {
    const config = await loadConfig();

    expect(config.AUTH_RATE_LIMIT_WINDOW_MINUTES).toBe(15);
    expect(config.LOGIN_RATE_LIMIT_MAX).toBe(10);
    expect(config.REFRESH_RATE_LIMIT_MAX).toBe(30);
  });

  it('reads numeric overrides from the environment', async () => {
    process.env.AUTH_RATE_LIMIT_WINDOW_MINUTES = '5';
    process.env.LOGIN_RATE_LIMIT_MAX = '3';
    process.env.REFRESH_RATE_LIMIT_MAX = '7';

    const config = await loadConfig();

    expect(config.AUTH_RATE_LIMIT_WINDOW_MINUTES).toBe(5);
    expect(config.LOGIN_RATE_LIMIT_MAX).toBe(3);
    expect(config.REFRESH_RATE_LIMIT_MAX).toBe(7);
  });

  it('accepts a window of 1440 minutes (the maximum)', async () => {
    process.env.AUTH_RATE_LIMIT_WINDOW_MINUTES = '1440';

    const config = await loadConfig();

    expect(config.AUTH_RATE_LIMIT_WINDOW_MINUTES).toBe(1440);
  });

  it('aborts startup for a window of 1441 minutes', async () => {
    process.env.AUTH_RATE_LIMIT_WINDOW_MINUTES = '1441';
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await expect(loadConfig()).rejects.toThrow();
      expect(exitSpy).toHaveBeenCalledWith(1);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('AUTH_RATE_LIMIT_WINDOW_MINUTES'),
      );
    } finally {
      exitSpy.mockRestore();
      consoleSpy.mockRestore();
    }
  });
});
