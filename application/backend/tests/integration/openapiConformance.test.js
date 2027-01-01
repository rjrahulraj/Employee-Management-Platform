import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import prisma from '../../src/config/prisma.js';
import { resetDb } from '../helpers/db.js';
import { createUser, CSRF_HEADER } from '../helpers/auth.js';
import { login, refresh, logout, me, refreshCookie } from '../helpers/authApi.js';
import {
  usersClient,
  createSession,
  createAdminSession,
  newUserBody,
  UNKNOWN_ID,
} from '../helpers/usersApi.js';
import { departmentsClient, createDepartment } from '../helpers/departmentsApi.js';
import { employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';
import { dashboardClient } from '../helpers/dashboardApi.js';
import {
  fetchDocument,
  implementedRoutes,
  operation,
  effectiveSecurity,
  deref,
  responseSchema,
  shapeErrors,
} from '../helpers/openapiDoc.js';

/**
 * Compares the OpenAPI document (Feature 11) with what the API really does: role
 * guards, status codes, response fields and component schemas.
 */

let api;
let doc;
let admin;
let hr;

beforeEach(async () => {
  await resetDb();
  // A new app per test, so that login rate-limit counters start at zero.
  api = request(createApp());
  doc = await fetchDocument(api);
  admin = await createAdminSession();
  hr = await createSession({ role: 'HR' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Asserts status and body of a real response against the documented operation. */
function expectDocumented(route, res, status) {
  expect(res.status, `${route}: ${JSON.stringify(res.body)}`).toBe(status);
  const schema = responseSchema(doc, route, status);
  expect(shapeErrors(doc, schema, res.body), `${route} ${status}`).toEqual([]);
}

/** Asserts a component schema lists exactly the fields of a real object. */
function expectComponent(name, real) {
  const schema = deref(doc, doc.components.schemas[name]);
  expect(Object.keys(schema.properties).sort(), name).toEqual(Object.keys(real).sort());
}

function send(route, session) {
  const [method, path] = route.split(' ');
  const url = path.replace('{id}', UNKNOWN_ID);
  let req = api[method.toLowerCase()](url);
  if (session) req = req.set('Cookie', session.header);
  return method === 'GET' ? req : req.set(CSRF_HEADER).send({});
}

describe('documented access rules match the route guards', () => {
  // Authorization runs before validation, so an unknown id or an empty body is
  // enough to reach the guard without changing any data.
  it('answers 401 exactly on operations that require a cookie', async () => {
    const routes = implementedRoutes().filter((r) => r !== 'GET /api/v1/openapi.json');

    for (const route of routes) {
      const needsCookie = effectiveSecurity(doc, route).some(
        (requirement) => Object.keys(requirement).length > 0,
      );
      const res = await send(route);
      expect(res.status === 401, `${route} answered ${res.status}`).toBe(needsCookie);
    }
  });

  it('answers 403 exactly to roles missing from x-roles', async () => {
    const routes = implementedRoutes().filter((route) => operation(doc, route)['x-roles']?.length);
    expect(routes.length).toBeGreaterThan(0);

    for (const route of routes) {
      const roles = operation(doc, route)['x-roles'];
      for (const [role, session] of [
        ['ADMIN', admin],
        ['HR', hr],
      ]) {
        const res = await send(route, session);
        expect(res.status, `${route} as ${role}`).not.toBe(401);
        expect(res.status === 403, `${route} as ${role} answered ${res.status}`).toBe(
          !roles.includes(role),
        );
      }
    }
  });
});

describe('documented responses match real responses', () => {
  it('users', async () => {
    const client = usersClient(api, admin);
    const body = newUserBody();

    const created = await client.create(body);
    expectDocumented('POST /api/v1/users', created, 201);
    expectComponent('User', created.body.data);
    const { id } = created.body.data;

    expectDocumented('POST /api/v1/users', await client.create(body), 409);
    expectDocumented('POST /api/v1/users', await client.create({}), 400);
    expectDocumented('GET /api/v1/users', await client.list(), 200);
    expectDocumented('GET /api/v1/users', await client.list({ limit: 101 }), 400);
    expectDocumented('GET /api/v1/users/{id}', await client.get(id), 200);
    expectDocumented('GET /api/v1/users/{id}', await client.get(UNKNOWN_ID), 404);
    expectDocumented('GET /api/v1/users/{id}', await client.get('not-a-uuid'), 400);
    expectDocumented('PATCH /api/v1/users/{id}', await client.update(id, { name: 'Renamed' }), 200);
    expectDocumented(
      'PATCH /api/v1/users/{id}/status',
      await client.setStatus(id, { isActive: false }),
      200,
    );
    expectDocumented(
      'PATCH /api/v1/users/{id}/status',
      await client.setStatus(admin.user.id, { isActive: false }),
      409,
    );
    expectDocumented('GET /api/v1/users', await usersClient(api, hr).list(), 403);
    expectDocumented('GET /api/v1/users', await usersClient(api).list(), 401);
  });

  it('departments', async () => {
    const client = departmentsClient(api, admin);
    const body = { name: 'Conformance', description: 'Synthetic' };

    const created = await client.create(body);
    expectDocumented('POST /api/v1/departments', created, 201);
    expectComponent('Department', created.body.data);
    const { id } = created.body.data;

    expectDocumented('POST /api/v1/departments', await client.create(body), 409);
    expectDocumented('GET /api/v1/departments', await client.list(), 200);
    expectDocumented('GET /api/v1/departments/{id}', await client.get(id), 200);
    expectDocumented('GET /api/v1/departments/{id}', await client.get(UNKNOWN_ID), 404);
    expectDocumented(
      'PATCH /api/v1/departments/{id}',
      await client.update(id, { description: null }),
      200,
    );
    expectDocumented(
      'PATCH /api/v1/departments/{id}/status',
      await client.setStatus(id, { isActive: false }),
      200,
    );
  });

  it('employees', async () => {
    const client = employeesClient(api, hr);
    const department = await createDepartment();
    const inactive = await createDepartment({ isActive: false });
    const body = newEmployeeBody(department.id);

    const created = await client.create(body);
    expectDocumented('POST /api/v1/employees', created, 201);
    expectComponent('Employee', created.body.data);
    const { id } = created.body.data;

    expectDocumented('POST /api/v1/employees', await client.create(body), 409);
    expectDocumented(
      'POST /api/v1/employees',
      await client.create(newEmployeeBody(UNKNOWN_ID)),
      404,
    );
    expectDocumented(
      'POST /api/v1/employees',
      await client.create(newEmployeeBody(inactive.id)),
      409,
    );
    expectDocumented('GET /api/v1/employees', await client.list(), 200);
    expectDocumented('GET /api/v1/employees/{id}', await client.get(id), 200);
    expectDocumented('PATCH /api/v1/employees/{id}', await client.update(id, { phone: null }), 200);
    expectDocumented(
      'PATCH /api/v1/employees/{id}/status',
      await client.setStatus(id, { isActive: false }),
      200,
    );
    expectDocumented(
      'PATCH /api/v1/departments/{id}/status',
      await departmentsClient(api, hr).setStatus(department.id, { isActive: false }),
      403,
    );
  });

  it('dashboard', async () => {
    const department = await createDepartment();
    await employeesClient(api, admin).create(newEmployeeBody(department.id));
    const client = dashboardClient(api, hr);

    expectDocumented('GET /api/v1/dashboard/overview', await client.overview(), 200);
    expectDocumented(
      'GET /api/v1/dashboard/department-distribution',
      await client.distribution(),
      200,
    );
    expectDocumented('GET /api/v1/dashboard/joining-trends', await client.trends(), 200);
    expectDocumented(
      'GET /api/v1/dashboard/joining-trends',
      await client.trends({ groupBy: 'week' }),
      400,
    );
    expectDocumented('GET /api/v1/dashboard/recent-employees', await client.recent(), 200);
  });

  it('audit logs', async () => {
    await departmentsClient(api, admin).create({ name: 'Audited' });

    const res = await api.get('/api/v1/audit-logs').set('Cookie', admin.header);

    expectDocumented('GET /api/v1/audit-logs', res, 200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expectComponent('AuditLog', res.body.data[0]);
  });

  it('authentication', async () => {
    const user = await createUser();

    const signedIn = await login(api, user.email);
    expectDocumented('POST /api/v1/auth/login', signedIn, 200);
    expectComponent('AuthUser', signedIn.body.data.user);

    const wrong = await login(api, user.email, 'Wrong-Synthetic-Pass-9!');
    expectDocumented('POST /api/v1/auth/login', wrong, 401);
    expectDocumented('POST /api/v1/auth/login', await login(api, 'not-an-email'), 400);
    const noCsrf = await api.post('/api/v1/auth/login').send({});
    expectDocumented('POST /api/v1/auth/login', noCsrf, 403);

    const current = await me(api, hr.accessToken);
    expectDocumented('GET /api/v1/auth/me', current, 200);
    expectComponent('AuthUser', current.body.data);
    expectDocumented('GET /api/v1/auth/me', await me(api), 401);

    const rotated = await refresh(api, refreshCookie(signedIn).value);
    expectDocumented('POST /api/v1/auth/refresh', rotated, 200);
    expectDocumented('POST /api/v1/auth/refresh', await refresh(api), 401);
    expectDocumented(
      'POST /api/v1/auth/logout',
      await logout(api, refreshCookie(rotated).value),
      200,
    );
  });

  it('rate limited login and refresh', async () => {
    // The default limits: 10 logins and 30 refreshes per window.
    const badLogin = () => api.post('/api/v1/auth/login').set(CSRF_HEADER).send({});
    for (let i = 0; i < 10; i += 1) await badLogin();
    for (let i = 0; i < 30; i += 1) await refresh(api);

    expectDocumented('POST /api/v1/auth/login', await badLogin(), 429);
    expectDocumented('POST /api/v1/auth/refresh', await refresh(api), 429);
  });

  it('error responses match the ErrorResponse component', async () => {
    const res = await usersClient(api, admin).create({});

    expect(res.status).toBe(400);
    expectComponent('ErrorResponse', res.body);
    const schema = deref(doc, doc.components.schemas.ErrorResponse);
    const error = deref(doc, schema.properties.error);
    expect(Object.keys(error.properties).sort()).toEqual(['code', 'details', 'requestId']);
    expect(shapeErrors(doc, doc.components.schemas.ErrorResponse, res.body)).toEqual([]);
  });

  it.each([
    'GET /api/v1/health',
    'GET /health/live',
    'GET /api/v1/health/ready',
    'GET /health/ready',
  ])('%s', async (route) => {
    expectDocumented(route, await api.get(route.split(' ')[1]), 200);
  });

  it.each(['GET /api/v1/health/ready', 'GET /health/ready'])(
    '%s while the database is unavailable',
    async (route) => {
      vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));

      expectDocumented(route, await api.get(route.split(' ')[1]), 503);
    },
  );
});
