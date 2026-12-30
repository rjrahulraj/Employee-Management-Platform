import { createHash } from 'crypto';
import request from 'supertest';
import { expect, vi } from 'vitest';
import { CSRF_HEADER, accessCookieHeader, refreshCookieHeader } from './auth.js';
import config from '../../src/config/index.js';

/**
 * HTTP-level helpers for the Feature 04 auth endpoints (login, refresh,
 * logout, me). Complements tests/helpers/auth.js, which creates users and
 * sessions without going through HTTP.
 */

/** Plaintext behind the passwordHash that createUser() stores. Synthetic. */
export const PASSWORD = 'Synthetic-Test-Pass-1!';

export const ALLOWED_ORIGIN = 'https://allowed-frontend.example.com';
export const FOREIGN_ORIGIN = 'https://attacker.example.com';

export function sha256(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

/** POST with the CSRF header that every unsafe /api/v1 request requires. */
function post(api, path) {
  return api.post(`/api/v1/auth/${path}`).set(CSRF_HEADER);
}

export function login(api, email, password = PASSWORD) {
  return post(api, 'login').send({ email, password });
}

export function refresh(api, refreshToken) {
  const req = post(api, 'refresh');
  return refreshToken === undefined ? req : req.set('Cookie', refreshCookieHeader(refreshToken));
}

export function logout(api, refreshToken) {
  const req = post(api, 'logout');
  return refreshToken === undefined ? req : req.set('Cookie', refreshCookieHeader(refreshToken));
}

export function me(api, accessToken) {
  const req = api.get('/api/v1/auth/me');
  return accessToken === undefined ? req : req.set('Cookie', accessCookieHeader(accessToken));
}

/**
 * Parses Set-Cookie headers into { name: { value, attributes } }. Attribute
 * names are lower-cased; flag attributes (HttpOnly, Secure) map to true.
 */
export function parseSetCookies(res) {
  const cookies = {};
  for (const header of res.headers['set-cookie'] ?? []) {
    const [pair, ...rest] = header.split(';').map((part) => part.trim());
    const separator = pair.indexOf('=');
    const attributes = {};
    for (const part of rest) {
      const [key, ...value] = part.split('=');
      attributes[key.toLowerCase()] = value.length ? value.join('=') : true;
    }
    cookies[pair.slice(0, separator)] = { value: pair.slice(separator + 1), attributes };
  }
  return cookies;
}

export function accessCookie(res) {
  return parseSetCookies(res)[config.ACCESS_COOKIE_NAME];
}

export function refreshCookie(res) {
  return parseSetCookies(res)[config.REFRESH_COOKIE_NAME];
}

/** Names of cookies the response set to a non-empty value (clearing is excluded). */
export function issuedCookieNames(res) {
  return Object.entries(parseSetCookies(res))
    .filter(([, cookie]) => cookie.value !== '')
    .map(([name]) => name);
}

/** Asserts the response expires both auth cookies, each on its original path. */
export function expectBothCookiesCleared(res) {
  const expected = [
    [accessCookie(res), '/'],
    [refreshCookie(res), '/api/v1/auth'],
  ];
  for (const [cookie, path] of expected) {
    expect(cookie).toBeDefined();
    expect(cookie.value).toBe('');
    expect(cookie.attributes.path).toBe(path);
    expect(new Date(cookie.attributes.expires).getTime()).toBeLessThan(Date.now());
  }
}

/** Error body without the per-request id, for "identical response" assertions. */
export function withoutRequestId(body) {
  const { requestId: _requestId, ...error } = body.error;
  return { ...body, error };
}

/** Asserts the standard error envelope with the given status and code. */
export function expectError(res, status, code) {
  expect(res.status).toBe(status);
  expect(res.body.success).toBe(false);
  expect(res.body.message).toBeTypeOf('string');
  expect(res.body.error.code).toBe(code);
  expect(res.body.error.requestId).toBeDefined();
}

const freshClients = [];

/**
 * Builds an app from a freshly loaded module graph so that env overrides reach
 * the frozen config. Always pair with restoreFreshApps() in afterEach.
 * @param {Record<string, string>} env
 */
export async function createFreshApi(env = {}) {
  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value);
  }
  vi.resetModules();
  const { createApp } = await import('../../src/app.js');
  const { default: client } = await import('../../src/config/prisma.js');
  freshClients.push(client);
  return request(createApp());
}

/** Restores env and module registry, and closes the extra Prisma clients. */
export async function restoreFreshApps() {
  vi.unstubAllEnvs();
  vi.resetModules();
  await Promise.all(freshClients.splice(0).map((client) => client.$disconnect()));
}
