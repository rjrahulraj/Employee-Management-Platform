import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import { resetDb, prisma } from '../helpers/db.js';
import { accessCookieHeader, refreshCookieHeader } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createSession, createAdminSession } from '../helpers/usersApi.js';
import { createDepartment, createEmployee } from '../helpers/departmentsApi.js';
import {
  EMPLOYEES_URL,
  employeesClient,
  newEmployeeBody,
  findEmployee,
} from '../helpers/employeesApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';

/** Feature 07 access control: AC1, FR9, AC9, plus "no deletion". */

// [label, request, success status]
const ENDPOINTS = [
  ['GET /employees', (client) => client.list(), 200],
  ['GET /employees/:id', (client, target) => client.get(target.id), 200],
  ['POST /employees', (client, target) => client.create(newEmployeeBody(target.departmentId)), 201],
  [
    'PATCH /employees/:id',
    (client, target) => client.update(target.id, { designation: 'Changed' }),
    200,
  ],
  [
    'PATCH /employees/:id/status',
    (client, target) => client.setStatus(target.id, { isActive: false }),
    200,
  ],
];

/** Flips one character in the middle of the JWT signature. */
function tamper(jwt) {
  const [header, payload, signature] = jwt.split('.');
  const middle = Math.floor(signature.length / 2);
  const swapped = signature[middle] === 'A' ? 'B' : 'A';
  return `${header}.${payload}.${signature.slice(0, middle)}${swapped}${signature.slice(middle + 1)}`;
}

/** A correctly signed access token that expired a minute ago. */
function expiredToken(userId) {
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

describe('employee access control', () => {
  let api;
  let target;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    const department = await createDepartment();
    target = await createEmployee(department.id);
  });

  /** Nothing was created and the target is exactly as before. */
  async function expectUntouched() {
    expect(await prisma.employee.count()).toBe(1);
    expect(await findEmployee(target.id)).toEqual(target);
  }

  async function expectUnauthenticated(res) {
    expectError(res, 401, 'UNAUTHENTICATED');
    expect(res.body.data).toBeUndefined();
    await expectUntouched();
  }

  describe.each(ENDPOINTS)('%s', (_label, send, successStatus) => {
    it.each(['ADMIN', 'HR'])('is available to an active %s', async (role) => {
      const caller = await createSession({ role });

      const res = await send(employeesClient(api, caller), target);

      expect(res.status, JSON.stringify(res.body)).toBe(successStatus);
    });

    it('returns 401 without a session', async () => {
      await expectUnauthenticated(await send(employeesClient(api), target));
    });

    it('returns 401 for a tampered access token', async () => {
      const admin = await createAdminSession();
      const forged = { header: accessCookieHeader(tamper(admin.accessToken)) };

      await expectUnauthenticated(await send(employeesClient(api, forged), target));
    });

    it('returns 401 for an expired access token', async () => {
      const admin = await createAdminSession();
      const expired = { header: accessCookieHeader(await expiredToken(admin.user.id)) };

      await expectUnauthenticated(await send(employeesClient(api, expired), target));
    });

    it.each(['ADMIN', 'HR'])(
      'returns 401 for a deactivated %s holding a valid token',
      async (role) => {
        const caller = await createSession({ role, status: 'INACTIVE' });

        await expectUnauthenticated(await send(employeesClient(api, caller), target));
      },
    );

    it('returns 401 when only a refresh token cookie is presented', async () => {
      const admin = await createAdminSession();
      const refreshOnly = { header: refreshCookieHeader(admin.refreshToken) };

      await expectUnauthenticated(await send(employeesClient(api, refreshOnly), target));
    });
  });

  it.each([
    ['POST /employees', (client) => client.create({ isActive: 'x' })],
    ['GET /employees', (client) => client.list({ limit: 'x' })],
    ['GET /employees/:id', (client) => client.get('not-a-uuid')],
    ['PATCH /employees/:id', (client) => client.update('not-a-uuid', {})],
    ['PATCH /employees/:id/status', (client) => client.setStatus('not-a-uuid', {})],
  ])('%s authenticates before validating its input', async (_label, send) => {
    const res = await send(employeesClient(api));

    expectError(res, 401, 'UNAUTHENTICATED');
    expect(res.body.error.details).toBeUndefined();
  });

  it.each([
    [
      'POST /employees',
      (req, target_) => req.post(EMPLOYEES_URL).send(newEmployeeBody(target_.departmentId)),
    ],
    [
      'PATCH /employees/:id',
      (req, target_) =>
        req.patch(`${EMPLOYEES_URL}/${target_.id}`).send({ designation: 'No Header' }),
    ],
    [
      'PATCH /employees/:id/status',
      (req, target_) =>
        req.patch(`${EMPLOYEES_URL}/${target_.id}/status`).send({ isActive: false }),
    ],
  ])('%s without the CSRF header is 403 and changes nothing', async (_label, send) => {
    const admin = await createAdminSession();
    // Positive control: the route exists and this session may use it.
    expect((await employeesClient(api, admin).get(target.id)).status).toBe(200);

    const res = await send(api, target).set('Cookie', admin.header);

    expectError(res, 403, 'FORBIDDEN');
    await expectUntouched();
  });

  it.each(['ADMIN', 'HR'])('does not let %s delete an employee (AC9)', async (role) => {
    const client = employeesClient(api, await createSession({ role }));
    // Positive control: the 404 below is about the method, not a missing router.
    expect((await client.get(target.id)).status).toBe(200);

    const res = await client.remove(target.id);

    expectError(res, 404, 'NOT_FOUND');
    await expectUntouched();
  });
});
