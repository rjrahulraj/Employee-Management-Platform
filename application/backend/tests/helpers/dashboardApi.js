import { expect } from 'vitest';
import { SignJWT } from 'jose';
import { prisma } from './db.js';
import { employeeData } from './departmentsApi.js';
import config from '../../src/config/index.js';

/**
 * Helpers for the Feature 09 (Dashboard APIs) suites. Behaviour is driven through
 * HTTP only; nothing here imports dashboard source files.
 */

export const DASHBOARD_URL = '/api/v1/dashboard';

export const ENDPOINTS = [
  'overview',
  'department-distribution',
  'joining-trends',
  'recent-employees',
];

/** Success messages given by the spec. It gives none for recent-employees. */
export const MESSAGES = {
  overview: 'Dashboard overview retrieved successfully',
  distribution: 'Department distribution retrieved successfully',
  trends: 'Joining trends retrieved successfully',
};

/**
 * Binds the dashboard endpoints to a session. Pass no session to send
 * unauthenticated requests.
 * @param {import('supertest').Agent} api
 * @param {{ header: string }} [session]
 */
export function dashboardClient(api, session) {
  // A raw query string is sent exactly as written, e.g. with repeated parameters.
  const get = (path, queryString = '') => {
    const req = api.get(`${DASHBOARD_URL}/${path}${queryString ? `?${queryString}` : ''}`);
    return session ? req.set('Cookie', session.header) : req;
  };
  return {
    get,
    overview: (query = {}) => get('overview').query(query),
    distribution: (query = {}) => get('department-distribution').query(query),
    trends: (query = {}) => get('joining-trends').query(query),
    recent: (query = {}) => get('recent-employees').query(query),
  };
}

// ---------------------------------------------------------------------------
// Fixtures (synthetic data only)
// ---------------------------------------------------------------------------

/** Inserts `count` employees into one department. */
export function seedEmployees(departmentId, count, overrides = {}) {
  return prisma.employee.createMany({
    data: Array.from({ length: count }, () => employeeData(departmentId, overrides)),
  });
}

/**
 * Inserts one employee per joining date. createdAt is pinned to a date no test
 * expects in a result, so grouping on the wrong column is always visible.
 * @param {string} departmentId
 * @param {string[]} dates - YYYY-MM-DD
 */
export function seedJoins(departmentId, dates, overrides = {}) {
  return prisma.employee.createMany({
    data: dates.map((date) =>
      employeeData(departmentId, {
        joiningDate: new Date(date),
        createdAt: new Date('2020-06-15T12:00:00.000Z'),
        ...overrides,
      }),
    ),
  });
}

/** Every row of every table, in a stable order, to prove that reads change nothing. */
export async function snapshotDatabase() {
  const byId = { orderBy: { id: 'asc' } };
  const [users, departments, employees, refreshTokens, auditLogs] = await Promise.all([
    prisma.user.findMany(byId),
    prisma.department.findMany(byId),
    prisma.employee.findMany(byId),
    prisma.refreshToken.findMany(byId),
    prisma.auditLog.findMany(byId),
  ]);
  return { users, departments, employees, refreshTokens, auditLogs };
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

/** Flips one character in the middle of the JWT signature. */
export function tamper(jwt) {
  const [header, payload, signature] = jwt.split('.');
  const middle = Math.floor(signature.length / 2);
  const swapped = signature[middle] === 'A' ? 'B' : 'A';
  return `${header}.${payload}.${signature.slice(0, middle)}${swapped}${signature.slice(middle + 1)}`;
}

/** A correctly signed access token that expired a minute ago. */
export function expiredToken(userId) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt(now - 3600)
    .setExpirationTime(now - 60)
    .sign(new TextEncoder().encode(config.JWT_ACCESS_SECRET));
}

// ---------------------------------------------------------------------------
// Response assertions
// ---------------------------------------------------------------------------

/**
 * Asserts a successful dashboard response with exactly this data. The body is
 * compared as a whole, so extra fields and `meta` fail the assertion.
 */
export function expectDashboard(res, message, data) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toEqual({ success: true, message, data });
}

/** Asserts a 400 that names `query.<parameter>` and leaks no internals. */
export function expectInvalidQuery(res, parameter) {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.success).toBe(false);
  expect(res.body.error.code).toBe('VALIDATION_ERROR');
  expect(res.body.data).toBeUndefined();
  expect(res.body.error.details.map((detail) => detail.field)).toContain(`query.${parameter}`);
  expect(JSON.stringify(res.body)).not.toMatch(/prisma|SELECT |"stack"/i);
}
