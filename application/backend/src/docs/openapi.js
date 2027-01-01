import config from '../config/index.js';
import { CSRF_HEADER_VALUE } from '../constants/auth.js';
import { schemas } from './schemas.js';
import { systemPaths } from './paths/system.paths.js';
import { authPaths } from './paths/auth.paths.js';
import { userPaths } from './paths/users.paths.js';
import { departmentPaths } from './paths/departments.paths.js';
import { employeePaths } from './paths/employees.paths.js';
import { dashboardPaths } from './paths/dashboard.paths.js';
import { auditLogPaths } from './paths/auditLogs.paths.js';

/**
 * The hand-written OpenAPI 3.1 description of the API (Feature 11). Every route,
 * validator or response change must be reflected here.
 */

const DESCRIPTION = `
REST API of the Employee Management Platform.

**Authentication** uses HttpOnly cookies only; an \`Authorization\` header is ignored.
\`POST /api/v1/auth/login\` sets an access cookie, sent with every request, and a refresh
cookie, sent only to \`/api/v1/auth\`. When the access cookie expires, call
\`POST /api/v1/auth/refresh\`; \`POST /api/v1/auth/logout\` ends the session.

**Authorization** is role based. Each protected operation lists its roles in \`x-roles\`.

**CSRF:** every POST and PATCH request needs the header \`X-Requested-With: ${CSRF_HEADER_VALUE}\`.

**Responses:** success is \`{ success: true, message, data, meta? }\`; an error is
\`{ success: false, message, error: { code, details?, requestId } }\`.
Request bodies are JSON. Unknown query parameters are ignored.
`.trim();

function cookieScheme(name, description) {
  return { type: 'apiKey', in: 'cookie', name, description };
}

const parameters = {
  Id: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
  CsrfHeader: {
    name: 'X-Requested-With',
    in: 'header',
    required: true,
    description: 'CSRF protection; the value is compared without regard to case',
    schema: { type: 'string', enum: [CSRF_HEADER_VALUE] },
  },
  Page: {
    name: 'page',
    in: 'query',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 2147483647, default: 1 },
  },
  Limit: {
    name: 'limit',
    in: 'query',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
  },
};

const stringHeader = (description) => ({ description, schema: { type: 'string' } });

const headers = {
  'X-Request-Id': stringHeader('Identifier of the request, for support and log lookup'),
  'Set-Cookie': stringHeader('Sets or clears the HttpOnly access and refresh cookies'),
  'Retry-After': stringHeader('Seconds to wait before retrying'),
  RateLimit: stringHeader('Limit, remaining requests and seconds until reset'),
  'RateLimit-Policy': stringHeader('Request quota and window length'),
};

/**
 * Builds the document. A function so that cookie names follow the configuration
 * of the app instance that serves it.
 * @returns {object} an OpenAPI 3.1 document
 */
export function buildOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Employee Management Platform API',
      version: '1.0.0',
      description: DESCRIPTION,
    },
    // Paths are complete, so the server is simply the origin that served the document.
    servers: [{ url: '/' }],
    tags: [
      { name: 'Health' },
      { name: 'Documentation' },
      { name: 'Authentication' },
      { name: 'Users' },
      { name: 'Departments' },
      { name: 'Employees' },
      { name: 'Dashboard' },
      { name: 'Audit logs' },
    ],
    paths: {
      ...systemPaths,
      ...authPaths,
      ...userPaths,
      ...departmentPaths,
      ...employeePaths,
      ...dashboardPaths,
      ...auditLogPaths,
    },
    components: {
      securitySchemes: {
        accessTokenCookie: cookieScheme(
          config.ACCESS_COOKIE_NAME,
          'Short-lived access token, set by login and refresh',
        ),
        refreshTokenCookie: cookieScheme(
          config.REFRESH_COOKIE_NAME,
          'Single-use refresh token, sent only to /api/v1/auth',
        ),
      },
      schemas,
      parameters,
      headers,
    },
  };
}
