import { describe, it, expect, afterEach } from 'vitest';
import { Validator } from '@seriousme/openapi-schema-validator';
import { z } from 'zod';
import { api } from '../helpers/app.js';
import { createFreshApi, restoreFreshApps } from '../helpers/authApi.js';
import {
  fetchDocument,
  implementedRoutes,
  apiRouterRoutes,
  documentedRoutes,
  operation,
  parameters,
  effectiveSecurity,
  deref,
  flatten,
  requestSchema,
  responseSchema,
} from '../helpers/openapiDoc.js';
import config from '../../src/config/index.js';
import { loginSchema } from '../../src/validators/auth.validator.js';
import * as users from '../../src/validators/user.validator.js';
import * as departments from '../../src/validators/department.validator.js';
import * as employees from '../../src/validators/employee.validator.js';
import * as dashboard from '../../src/validators/dashboard.validator.js';
import { listAuditLogsQuerySchema } from '../../src/validators/audit.validator.js';

/**
 * Content of the OpenAPI document (Feature 11), compared with the routers and
 * validators. Behaviour-based comparisons are in openapiConformance.test.js.
 */

const HEALTH = [
  'GET /api/v1/health',
  'GET /api/v1/health/ready',
  'GET /health/live',
  'GET /health/ready',
];

const PUBLIC_ROUTES = [
  ...HEALTH,
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/logout',
  'GET /api/v1/openapi.json',
];

const REFRESH = 'POST /api/v1/auth/refresh';

const REQUEST_BODIES = {
  'POST /api/v1/auth/login': loginSchema,
  'POST /api/v1/users': users.createUserSchema,
  'PATCH /api/v1/users/{id}': users.updateUserSchema,
  'PATCH /api/v1/users/{id}/status': users.updateUserStatusSchema,
  'POST /api/v1/departments': departments.createDepartmentSchema,
  'PATCH /api/v1/departments/{id}': departments.updateDepartmentSchema,
  'PATCH /api/v1/departments/{id}/status': departments.updateDepartmentStatusSchema,
  'POST /api/v1/employees': employees.createEmployeeSchema,
  'PATCH /api/v1/employees/{id}': employees.updateEmployeeSchema,
  'PATCH /api/v1/employees/{id}/status': employees.updateEmployeeStatusSchema,
};

const QUERIES = {
  'GET /api/v1/users': users.listUsersQuerySchema,
  'GET /api/v1/departments': departments.listDepartmentsQuerySchema,
  'GET /api/v1/employees': employees.listEmployeesQuerySchema,
  'GET /api/v1/dashboard/joining-trends': dashboard.joiningTrendsQuerySchema,
  'GET /api/v1/dashboard/recent-employees': dashboard.recentEmployeesQuerySchema,
  'GET /api/v1/audit-logs': listAuditLogsQuerySchema,
};

const PAGINATED = [
  'GET /api/v1/users',
  'GET /api/v1/departments',
  'GET /api/v1/employees',
  'GET /api/v1/audit-logs',
];

/** Statuses each operation really produces. 500, 503, 413 and 415 may be documented too. */
const STATUSES = {
  'GET /api/v1/health': [200],
  'GET /health/live': [200],
  'GET /api/v1/health/ready': [200, 503],
  'GET /health/ready': [200, 503],
  'GET /api/v1/openapi.json': [200],
  'POST /api/v1/auth/login': [200, 400, 401, 403, 429],
  'POST /api/v1/auth/refresh': [200, 401, 403, 429],
  'POST /api/v1/auth/logout': [200, 403],
  'GET /api/v1/auth/me': [200, 401],
  'POST /api/v1/users': [201, 400, 401, 403, 409],
  'GET /api/v1/users': [200, 400, 401, 403],
  'GET /api/v1/users/{id}': [200, 400, 401, 403, 404],
  'PATCH /api/v1/users/{id}': [200, 400, 401, 403, 404, 409],
  'PATCH /api/v1/users/{id}/status': [200, 400, 401, 403, 404, 409],
  'POST /api/v1/departments': [201, 400, 401, 403, 409],
  'GET /api/v1/departments': [200, 400, 401, 403],
  'GET /api/v1/departments/{id}': [200, 400, 401, 403, 404],
  'PATCH /api/v1/departments/{id}': [200, 400, 401, 403, 404, 409],
  'PATCH /api/v1/departments/{id}/status': [200, 400, 401, 403, 404, 409],
  // 404 on create: the referenced department does not exist.
  'POST /api/v1/employees': [201, 400, 401, 403, 404, 409],
  'GET /api/v1/employees': [200, 400, 401, 403],
  'GET /api/v1/employees/{id}': [200, 400, 401, 403, 404],
  'PATCH /api/v1/employees/{id}': [200, 400, 401, 403, 404, 409],
  'PATCH /api/v1/employees/{id}/status': [200, 400, 401, 403, 404, 409],
  'GET /api/v1/dashboard/overview': [200, 401, 403],
  'GET /api/v1/dashboard/department-distribution': [200, 401, 403],
  'GET /api/v1/dashboard/joining-trends': [200, 400, 401, 403],
  'GET /api/v1/dashboard/recent-employees': [200, 400, 401, 403],
  'GET /api/v1/audit-logs': [200, 400, 401, 403],
};

/** The object schema behind refine() wrappers. */
function objectSchema(schema) {
  return schema instanceof z.ZodEffects ? objectSchema(schema.innerType()) : schema;
}

let cached;
const getDocument = () => (cached ??= fetchDocument(api));

/** The documented schema of one request body field or query parameter. */
async function bodyField(route, name) {
  const doc = await getDocument();
  return flatten(doc, requestSchema(doc, route).properties?.[name]);
}

async function queryParameter(route, name) {
  const doc = await getDocument();
  const found = parameters(doc, route).find((p) => p.in === 'query' && p.name === name);
  expect(found, `${route} does not document the query parameter ${name}`).toBeDefined();
  return flatten(doc, found.schema);
}

describe('OpenAPI document', () => {
  describe('validity and coverage', () => {
    it('is a valid OpenAPI 3.1 document with resolvable references', async () => {
      const doc = await getDocument();
      const validator = new Validator();

      const result = await validator.validate(structuredClone(doc));

      expect(result.valid, JSON.stringify(result.errors)).toBe(true);
      expect(validator.version).toBe('3.1');
    });

    it('derives the routes of Features 01 to 10 from the routers', () => {
      const routes = apiRouterRoutes();

      expect(routes.length).toBeGreaterThanOrEqual(26);
      expect(routes).toEqual(
        expect.arrayContaining([
          'GET /api/v1/health',
          'GET /api/v1/auth/me',
          'PATCH /api/v1/users/{id}/status',
          'GET /api/v1/audit-logs',
        ]),
      );
    });

    it('documents exactly the implemented paths and methods', async () => {
      const doc = await getDocument();

      expect(documentedRoutes(doc)).toEqual(implementedRoutes());
    });

    it('declares a required path parameter for every {id} path', async () => {
      const doc = await getDocument();

      for (const route of implementedRoutes().filter((r) => r.includes('{id}'))) {
        const id = parameters(doc, route).find((p) => p.in === 'path' && p.name === 'id');
        expect(id?.required, route).toBe(true);
      }
    });
  });

  describe('security schemes', () => {
    afterEach(async () => {
      await restoreFreshApps();
    });

    it('declares only the two cookie schemes, named from the configuration', async () => {
      const doc = await getDocument();

      expect(doc.components.securitySchemes).toEqual({
        accessTokenCookie: expect.objectContaining({
          type: 'apiKey',
          in: 'cookie',
          name: config.ACCESS_COOKIE_NAME,
        }),
        refreshTokenCookie: expect.objectContaining({
          type: 'apiKey',
          in: 'cookie',
          name: config.REFRESH_COOKIE_NAME,
        }),
      });
    });

    it('follows custom cookie names', async () => {
      const client = await createFreshApi({
        ACCESS_COOKIE_NAME: 'custom_access',
        REFRESH_COOKIE_NAME: 'custom_refresh',
      });

      const doc = await fetchDocument(client);

      expect(doc.components.securitySchemes.accessTokenCookie.name).toBe('custom_access');
      expect(doc.components.securitySchemes.refreshTokenCookie.name).toBe('custom_refresh');
    });

    it.each(PUBLIC_ROUTES)('marks %s as public', async (route) => {
      const doc = await getDocument();

      const security = effectiveSecurity(doc, route);

      expect(security.flatMap((requirement) => Object.keys(requirement))).toEqual([]);
      expect(operation(doc, route)['x-roles'] ?? []).toEqual([]);
    });

    it('requires the refresh cookie for refresh', async () => {
      const doc = await getDocument();

      const security = effectiveSecurity(doc, REFRESH);

      expect(security.map((requirement) => Object.keys(requirement))).toEqual([
        ['refreshTokenCookie'],
      ]);
    });

    it('requires the access cookie and lists roles on every other operation', async () => {
      const doc = await getDocument();
      const protectedRoutes = implementedRoutes().filter(
        (route) => !PUBLIC_ROUTES.includes(route) && route !== REFRESH,
      );

      for (const route of protectedRoutes) {
        const security = effectiveSecurity(doc, route);
        expect(
          security.map((requirement) => Object.keys(requirement)),
          route,
        ).toEqual([['accessTokenCookie']]);
        const roles = operation(doc, route)['x-roles'];
        expect(Array.isArray(roles) && roles.length > 0, `${route} x-roles`).toBe(true);
      }
    });

    it('lists ADMIN and HR for /auth/me', async () => {
      const doc = await getDocument();

      const roles = operation(doc, 'GET /api/v1/auth/me')['x-roles'];

      expect([...roles].sort()).toEqual(['ADMIN', 'HR']);
    });
  });

  describe('CSRF header', () => {
    it('is a required header parameter on every POST and PATCH operation', async () => {
      const doc = await getDocument();
      const unsafe = implementedRoutes().filter((route) => /^(POST|PATCH) /.test(route));
      expect(unsafe.length).toBeGreaterThan(0);

      for (const route of unsafe) {
        const header = parameters(doc, route).find(
          (p) => p.in === 'header' && p.name.toLowerCase() === 'x-requested-with',
        );
        expect(header?.required, route).toBe(true);
      }
    });
  });

  describe('request bodies match the validators', () => {
    it.each(Object.entries(REQUEST_BODIES))('%s', async (route, zodSchema) => {
      const doc = await getDocument();
      const { shape, _def: definition } = objectSchema(zodSchema);

      const schema = requestSchema(doc, route);

      expect(Object.keys(schema.properties ?? {}).sort()).toEqual(Object.keys(shape).sort());
      const required = Object.keys(shape).filter((key) => !shape[key].isOptional());
      expect([...(schema.required ?? [])].sort()).toEqual(required.sort());
      if (definition.unknownKeys === 'strict') {
        expect(schema.additionalProperties).toBe(false);
      }
      expect(deref(doc, operation(doc, route).requestBody).required).toBe(true);
    });

    it('documents no request body on refresh and logout', async () => {
      const doc = await getDocument();

      expect(operation(doc, REFRESH).requestBody).toBeUndefined();
      expect(operation(doc, 'POST /api/v1/auth/logout').requestBody).toBeUndefined();
    });
  });

  describe('query parameters match the validators', () => {
    it.each(implementedRoutes().filter((route) => route.startsWith('GET ')))(
      '%s',
      async (route) => {
        const doc = await getDocument();
        const expected = QUERIES[route] ? Object.keys(objectSchema(QUERIES[route]).shape) : [];

        const query = parameters(doc, route).filter((p) => p.in === 'query');

        expect(query.map((p) => p.name).sort()).toEqual(expected.sort());
        // Every query parameter of this API has a default or may be omitted.
        expect(query.filter((p) => p.required)).toEqual([]);
      },
    );
  });

  describe('validation limits and enums', () => {
    it('documents the minimum password length for user creation only', async () => {
      expect((await bodyField('POST /api/v1/users', 'password')).minLength).toBe(12);
      // Login accepts whatever was set earlier.
      const login = await bodyField('POST /api/v1/auth/login', 'password');
      expect(login.minLength ?? 0).toBeLessThanOrEqual(1);
      expect(login.maxLength).toBe(128);
    });

    it.each([
      ['POST /api/v1/users', 'name'],
      ['PATCH /api/v1/users/{id}', 'name'],
      ['POST /api/v1/departments', 'name'],
      ['PATCH /api/v1/departments/{id}', 'name'],
      ['POST /api/v1/employees', 'firstName'],
      ['POST /api/v1/employees', 'lastName'],
    ])('documents maxLength 100 for %s %s', async (route, field) => {
      expect((await bodyField(route, field)).maxLength).toBe(100);
    });

    it.each([
      ['GET /api/v1/users', 100],
      ['GET /api/v1/departments', 100],
      ['GET /api/v1/employees', 100],
      ['GET /api/v1/audit-logs', 100],
      ['GET /api/v1/dashboard/recent-employees', 20],
    ])('documents the maximum limit of %s', async (route, maximum) => {
      expect((await queryParameter(route, 'limit')).maximum).toBe(maximum);
    });

    it('documents the sortBy values', async () => {
      const schema = await queryParameter('GET /api/v1/employees', 'sortBy');

      expect([...(schema.enum ?? [])].sort()).toEqual(
        ['createdAt', 'dateOfJoining', 'employeeCode', 'firstName', 'lastName'].sort(),
      );
    });

    it('documents the groupBy values', async () => {
      const schema = await queryParameter('GET /api/v1/dashboard/joining-trends', 'groupBy');

      expect([...(schema.enum ?? [])].sort()).toEqual(['month', 'year']);
    });
  });

  describe('components and response formats', () => {
    it.each(['User', 'AuthUser', 'Department', 'Employee', 'AuditLog', 'ErrorResponse'])(
      'defines the %s schema with flat properties',
      async (name) => {
        const doc = await getDocument();

        const schema = doc.components.schemas[name];

        expect(schema?.properties).toBeDefined();
        expect(schema.allOf).toBeUndefined();
      },
    );

    it('wraps every success response in the success envelope', async () => {
      const doc = await getDocument();
      const routes = implementedRoutes().filter((r) => r !== 'GET /api/v1/openapi.json');

      for (const route of routes) {
        const status = route.startsWith('POST') && STATUSES[route]?.includes(201) ? 201 : 200;
        const schema = flatten(doc, responseSchema(doc, route, status));
        expect(Object.keys(schema.properties ?? {}), route).toEqual(
          expect.arrayContaining(['success', 'message', 'data']),
        );
      }
    });

    it.each(PAGINATED)('documents the pagination meta of %s', async (route) => {
      const doc = await getDocument();

      const schema = flatten(doc, responseSchema(doc, route, 200));
      const meta = flatten(doc, schema.properties?.meta);

      expect(Object.keys(meta.properties ?? {}).sort()).toEqual(
        ['limit', 'page', 'total', 'totalPages'].sort(),
      );
    });

    it('uses the error envelope for every documented error response', async () => {
      const doc = await getDocument();
      let checked = 0;

      for (const route of implementedRoutes()) {
        for (const status of Object.keys(operation(doc, route).responses)) {
          if (!/^[45]/.test(status)) continue;
          const schema = flatten(doc, responseSchema(doc, route, status));
          expect(Object.keys(schema.properties ?? {}), `${route} ${status}`).toEqual(
            expect.arrayContaining(['success', 'message', 'error']),
          );
          checked += 1;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });

    // Not every validation error or duplicate carries details, so the wording
    // must not promise them.
    it('describes error details as something that may be present', async () => {
      const doc = await getDocument();

      const error = flatten(doc, doc.components.schemas.ErrorResponse.properties.error);

      expect(flatten(doc, error.properties.details).description).toMatch(/\bmay\b/i);
    });
  });

  describe('status codes', () => {
    it.each(Object.entries(STATUSES))('%s', async (route, expected) => {
      const doc = await getDocument();

      const documented = Object.keys(operation(doc, route).responses).map(Number);

      expect(documented).toEqual(expect.arrayContaining(expected));
      const tolerated = [413, 415, 500, 503];
      // Malformed JSON is rejected before any route handler runs.
      if (/^(POST|PATCH) /.test(route)) tolerated.push(400);
      if (route === 'GET /api/v1/auth/me') tolerated.push(403);
      if (route === 'GET /api/v1/openapi.json') tolerated.push(404);
      const unexpected = documented.filter((s) => !expected.includes(s) && !tolerated.includes(s));
      expect(unexpected, `${route} documents statuses it never returns`).toEqual([]);
    });
  });

  describe('no secrets or internal details', () => {
    it.each([
      'passwordHash',
      'password_hash',
      'tokenHash',
      'token_hash',
      'familyId',
      'replacedById',
      'DATABASE_URL',
      'JWT_ACCESS_SECRET',
      'postgresql://',
      'prisma',
    ])('never mentions %s', async (term) => {
      const doc = await getDocument();

      expect(JSON.stringify(doc).toLowerCase()).not.toContain(term.toLowerCase());
    });

    it('contains no configured secret value or password hash', async () => {
      const serialized = JSON.stringify(await getDocument());

      expect(serialized).not.toContain(config.JWT_ACCESS_SECRET);
      expect(serialized).not.toContain(config.DATABASE_URL);
      expect(serialized).not.toMatch(/\$2[aby]\$\d\d\$/);
    });
  });
});
