import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { accessCookieHeader, refreshCookieHeader } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createSession, createAdminSession } from '../helpers/usersApi.js';
import {
  DEPARTMENTS_URL,
  departmentsClient,
  createDepartment,
  findDepartment,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/** Feature 06 access control: AC1, AC2, AC3, FR7, FR8, plus "no deletion". */

// [label, request, success status, whether HR is allowed]
const ENDPOINTS = [
  ['GET /departments', (client) => client.list(), 200, true],
  ['GET /departments/:id', (client, id) => client.get(id), 200, true],
  ['POST /departments', (client) => client.create({ name: 'Brand New' }), 201, false],
  ['PATCH /departments/:id', (client, id) => client.update(id, { name: 'Changed' }), 200, false],
  [
    'PATCH /departments/:id/status',
    (client, id) => client.setStatus(id, { isActive: false }),
    200,
    false,
  ],
];

const READS = ENDPOINTS.filter(([, , , hrAllowed]) => hrAllowed);
const WRITES = ENDPOINTS.filter(([, , , hrAllowed]) => !hrAllowed);

/** Flips one character in the middle of the JWT signature. */
function tamper(jwt) {
  const [header, payload, signature] = jwt.split('.');
  const middle = Math.floor(signature.length / 2);
  const swapped = signature[middle] === 'A' ? 'B' : 'A';
  return `${header}.${payload}.${signature.slice(0, middle)}${swapped}${signature.slice(middle + 1)}`;
}

describe('department access control', () => {
  let api;
  let target;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    target = await createDepartment({ name: 'Target Dept', description: 'Original' });
  });

  /** Nothing was created and the target is exactly as before. */
  async function expectUntouched() {
    expect(await prisma.department.count()).toBe(1);
    expect(await findDepartment(target.id)).toEqual(target);
  }

  describe.each(ENDPOINTS)('%s', (_label, send, successStatus) => {
    it('is available to an active ADMIN', async () => {
      const admin = await createAdminSession();

      const res = await send(departmentsClient(api, admin), target.id);

      expect(res.status, JSON.stringify(res.body)).toBe(successStatus);
    });

    it('returns 401 without a session', async () => {
      const res = await send(departmentsClient(api), target.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      expect(res.body.data).toBeUndefined();
      await expectUntouched();
    });

    it('returns 401 for a tampered access token', async () => {
      const admin = await createAdminSession();
      const forged = { header: accessCookieHeader(tamper(admin.accessToken)) };

      const res = await send(departmentsClient(api, forged), target.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      await expectUntouched();
    });

    it.each(['ADMIN', 'HR'])(
      'returns 401 for a deactivated %s holding a valid token',
      async (role) => {
        const caller = await createSession({ role, status: 'INACTIVE' });

        const res = await send(departmentsClient(api, caller), target.id);

        expectError(res, 401, 'UNAUTHENTICATED');
        await expectUntouched();
      },
    );

    it('returns 401 when only a refresh token cookie is presented', async () => {
      const admin = await createAdminSession();
      const refreshOnly = { header: refreshCookieHeader(admin.refreshToken) };

      const res = await send(departmentsClient(api, refreshOnly), target.id);

      expectError(res, 401, 'UNAUTHENTICATED');
      await expectUntouched();
    });
  });

  describe.each(READS)('%s', (_label, send, successStatus) => {
    it('is available to HR', async () => {
      const hr = await createSession({ role: 'HR' });

      const res = await send(departmentsClient(api, hr), target.id);

      expect(res.status, JSON.stringify(res.body)).toBe(successStatus);
    });
  });

  describe.each(WRITES)('%s', (_label, send) => {
    it('returns 403 for HR and changes nothing', async () => {
      const hr = await createSession({ role: 'HR' });

      const res = await send(departmentsClient(api, hr), target.id);

      expectError(res, 403, 'FORBIDDEN');
      expect(res.body.data).toBeUndefined();
      await expectUntouched();
    });
  });

  it.each([
    ['POST /departments', (client) => client.create({ isActive: 'x' })],
    ['PATCH /departments/:id', (client) => client.update('not-a-uuid', {})],
    ['PATCH /departments/:id/status', (client) => client.setStatus('not-a-uuid', {})],
  ])('%s rejects HR before validating its input', async (_label, send) => {
    const hr = await createSession({ role: 'HR' });

    const res = await send(departmentsClient(api, hr));

    expectError(res, 403, 'FORBIDDEN');
    expect(res.body.error.details).toBeUndefined();
  });

  it.each([
    ['POST /departments', (req) => req.post(DEPARTMENTS_URL).send({ name: 'No Header' })],
    [
      'PATCH /departments/:id',
      (req, id) => req.patch(`${DEPARTMENTS_URL}/${id}`).send({ name: 'No Header' }),
    ],
    [
      'PATCH /departments/:id/status',
      (req, id) => req.patch(`${DEPARTMENTS_URL}/${id}/status`).send({ isActive: false }),
    ],
  ])('%s without the CSRF header is 403 and changes nothing', async (_label, send) => {
    const admin = await createAdminSession();
    // Positive control: the route exists and this session may use it.
    expect((await departmentsClient(api, admin).get(target.id)).status).toBe(200);

    const res = await send(api, target.id).set('Cookie', admin.header);

    expectError(res, 403, 'FORBIDDEN');
    await expectUntouched();
  });

  it('does not support deleting a department', async () => {
    const client = departmentsClient(api, await createAdminSession());
    // Positive control: the 404 below is about the method, not a missing router.
    expect((await client.get(target.id)).status).toBe(200);

    const res = await client.remove(target.id);

    expectError(res, 404, 'NOT_FOUND');
    await expectUntouched();
  });
});
