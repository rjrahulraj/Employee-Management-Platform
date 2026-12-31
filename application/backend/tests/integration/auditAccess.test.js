import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { CSRF_HEADER, accessCookieHeader, refreshCookieHeader } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession, createSession } from '../helpers/usersApi.js';
import { tamper, expiredToken } from '../helpers/dashboardApi.js';
import { AUDIT_URL, auditClient, auditRows, seedAuditLog } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/** Who may read audit logs (AC6) and the absence of write routes (AC7). */

let api;
let admin;
let record;

beforeEach(async () => {
  await resetDb();
  api = request(createApp());
  admin = await createAdminSession();
  record = await seedAuditLog({ userId: admin.user.id });
});

const QUERIES = [
  ['no query', {}],
  ['a filter', { outcome: 'FAILURE' }],
  ['an invalid query', { limit: '1000', from: 'bad' }],
];

function expectNothingDisclosed(res) {
  expect(res.body.data).toBeUndefined();
  expect(res.body.meta).toBeUndefined();
  expect(res.body.error.details).toBeUndefined();
  expect(JSON.stringify(res.body)).not.toContain(record.id);
}

const withCookie = (cookie) => api.get(AUDIT_URL).set('Cookie', cookie);

it.each([
  ['there is no session', () => api.get(AUDIT_URL)],
  ['the token is tampered with', () => withCookie(accessCookieHeader(tamper(admin.accessToken)))],
  [
    'the token has expired',
    async () => withCookie(accessCookieHeader(await expiredToken(admin.user.id))),
  ],
  ['only a refresh cookie is sent', () => withCookie(refreshCookieHeader(admin.refreshToken))],
  [
    'the administrator has been deactivated',
    async () => {
      await prisma.user.update({ where: { id: admin.user.id }, data: { status: 'INACTIVE' } });
      return auditClient(api, admin).list();
    },
  ],
])('AL-160 answers 401 when %s (AC6)', async (_label, send) => {
  const res = await send();

  expectError(res, 401, 'UNAUTHENTICATED');
  expectNothingDisclosed(res);
});

it.each(QUERIES)('AL-161 answers 401 before validation with %s (AC6)', async (_label, query) => {
  const res = await auditClient(api).list(query);

  expectError(res, 401, 'UNAUTHENTICATED');
  expectNothingDisclosed(res);
});

it.each(QUERIES)('AL-162 answers 403 to HR with %s (AC6)', async (_label, query) => {
  const hr = await createSession({ role: 'HR' });

  const res = await auditClient(api, hr).list(query);

  expectError(res, 403, 'FORBIDDEN');
  expectNothingDisclosed(res);
});

it('AL-163 answers 200 to an active ADMIN (AC6)', async () => {
  const res = await auditClient(api, admin).list();

  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.data.map((item) => item.id)).toEqual([record.id]);
});

it('AL-164 refuses an administrator demoted after signing in (AC6)', async () => {
  await prisma.user.update({ where: { id: admin.user.id }, data: { role: 'HR' } });

  expectError(await auditClient(api, admin).list(), 403, 'FORBIDDEN');
});

describe.each(['post', 'put', 'patch', 'delete'])('%s (AC7)', (method) => {
  it.each([
    ['the collection', () => AUDIT_URL],
    ['one record', () => `${AUDIT_URL}/${record.id}`],
  ])('AL-165 has no route on %s and leaves records untouched', async (_label, url) => {
    const before = await auditRows();

    const res = await api[method](url())
      .set(CSRF_HEADER)
      .set('Cookie', admin.header)
      .send({ action: 'TAMPERED', outcome: 'SUCCESS', metadata: null });

    expectError(res, 404, 'NOT_FOUND');
    expect(await auditRows()).toEqual(before);
  });
});
