import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Unit tests for src/utils/cookie.js (AC11).
 *
 * Mocks config per test (vi.resetModules + vi.doMock) so both production
 * (Secure=true, SameSite=strict) and local (Secure=false) environments can
 * be exercised without depending on real env vars.
 */
function mockConfig(overrides = {}) {
  vi.doMock('../../src/config/index.js', () => ({
    default: Object.freeze({
      NODE_ENV: 'production',
      ACCESS_COOKIE_NAME: 'accessToken',
      REFRESH_COOKIE_NAME: 'refreshToken',
      ACCESS_TOKEN_TTL: '15m',
      REFRESH_TOKEN_TTL_DAYS: 7,
      COOKIE_SECURE: true,
      COOKIE_SAME_SITE: 'strict',
      ...overrides,
    }),
  }));
}

function createMockRes() {
  return {
    cookie: vi.fn(),
    clearCookie: vi.fn(),
  };
}

beforeEach(() => {
  vi.resetModules();
});

describe('setAuthCookies (AC11)', () => {
  it('sets the access-token cookie with the configured name and value', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'access-raw', refreshToken: 'refresh-raw' });

    const accessCall = res.cookie.mock.calls.find(([name]) => name === 'accessToken');
    expect(accessCall).toBeDefined();
    expect(accessCall[1]).toBe('access-raw');
  });

  it('sets the refresh-token cookie with the configured name and value', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'access-raw', refreshToken: 'refresh-raw' });

    const refreshCall = res.cookie.mock.calls.find(([name]) => name === 'refreshToken');
    expect(refreshCall).toBeDefined();
    expect(refreshCall[1]).toBe('refresh-raw');
  });

  it('marks both cookies HttpOnly', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.httpOnly).toBe(true);
    }
  });

  it('sets Secure=true when COOKIE_SECURE is true', async () => {
    mockConfig({ COOKIE_SECURE: true });
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.secure).toBe(true);
    }
  });

  it('sets Secure=false when COOKIE_SECURE is false', async () => {
    mockConfig({ COOKIE_SECURE: false, NODE_ENV: 'development' });
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.secure).toBe(false);
    }
  });

  it('sets SameSite from config (strict)', async () => {
    mockConfig({ COOKIE_SAME_SITE: 'strict' });
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.sameSite).toBe('strict');
    }
  });

  it('sets SameSite from config (lax)', async () => {
    mockConfig({ COOKIE_SAME_SITE: 'lax' });
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.sameSite).toBe('lax');
    }
  });

  it('sets the access cookie path to "/"', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    const accessCall = res.cookie.mock.calls.find(([name]) => name === 'accessToken');
    expect(accessCall[2].path).toBe('/');
  });

  it('sets the refresh cookie path to "/api/v1/auth"', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    const refreshCall = res.cookie.mock.calls.find(([name]) => name === 'refreshToken');
    expect(refreshCall[2].path).toBe('/api/v1/auth');
  });

  it('sets the access cookie maxAge to the access-token TTL in ms (15m default)', async () => {
    mockConfig({ ACCESS_TOKEN_TTL: '15m' });
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    const accessCall = res.cookie.mock.calls.find(([name]) => name === 'accessToken');
    expect(accessCall[2].maxAge).toBe(15 * 60 * 1000);
  });

  it('sets the refresh cookie maxAge to the time remaining until its expiresAt', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();
    const expiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000); // 2 days out

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r', refreshExpiresAt: expiresAt });

    const refreshCall = res.cookie.mock.calls.find(([name]) => name === 'refreshToken');
    // setAuthCookies computes maxAge from Date.now() called before this assertion's own
    // Date.now(), so the actual value is always >= expectedMaxAge; bound the gap instead
    // of requiring an exact or inverted ordering, to avoid clock-tick flakiness.
    const expectedMaxAge = expiresAt.getTime() - Date.now();
    expect(refreshCall[2].maxAge).toBeGreaterThanOrEqual(expectedMaxAge);
    expect(refreshCall[2].maxAge).toBeLessThan(expectedMaxAge + 2000);
  });

  it('does not set a Domain attribute', async () => {
    mockConfig();
    const { setAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    setAuthCookies(res, { accessToken: 'a', refreshToken: 'r' });

    for (const [, , options] of res.cookie.mock.calls) {
      expect(options.domain).toBeUndefined();
    }
  });
});

describe('clearAuthCookies (AC11)', () => {
  it('clears both cookies by configured name', async () => {
    mockConfig();
    const { clearAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    clearAuthCookies(res);

    const names = res.clearCookie.mock.calls.map(([name]) => name);
    expect(names).toContain('accessToken');
    expect(names).toContain('refreshToken');
  });

  it('clears using the same path, httpOnly, secure and sameSite attributes used when setting', async () => {
    mockConfig({ COOKIE_SECURE: true, COOKIE_SAME_SITE: 'strict' });
    const { clearAuthCookies } = await import('../../src/utils/cookie.js');
    const res = createMockRes();

    clearAuthCookies(res);

    const accessClear = res.clearCookie.mock.calls.find(([name]) => name === 'accessToken');
    const refreshClear = res.clearCookie.mock.calls.find(([name]) => name === 'refreshToken');

    expect(accessClear[1]).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
    });
    expect(refreshClear[1]).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/v1/auth',
    });
  });
});
