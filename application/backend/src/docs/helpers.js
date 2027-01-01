import { ROLES } from '../constants/roles.js';

/**
 * Building blocks of the OpenAPI document (Feature 11), so that each path file
 * only states what is specific to its endpoints.
 */

/** Who may call an operation. */
export const ACCESS = Object.freeze({
  PUBLIC: { security: [] },
  REFRESH_COOKIE: { security: [{ refreshTokenCookie: [] }] },
  // Any signed-in user: there is no role guard, so no 403.
  SIGNED_IN: { security: [{ accessTokenCookie: [] }], roles: ROLES },
  ADMIN: { security: [{ accessTokenCookie: [] }], roles: ['ADMIN'], roleGuard: true },
  ADMIN_OR_HR: { security: [{ accessTokenCookie: [] }], roles: ['ADMIN', 'HR'], roleGuard: true },
});

export const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
export const parameterRef = (name) => ({ $ref: `#/components/parameters/${name}` });
const headerRef = (name) => ({ $ref: `#/components/headers/${name}` });

export const arrayOf = (items) => ({ type: 'array', items });

/** An object whose listed properties are all required unless `optional` names them. */
export function object(properties, { optional = [], ...rest } = {}) {
  const required = Object.keys(properties).filter((key) => !optional.includes(key));
  return { type: 'object', ...(required.length > 0 && { required }), properties, ...rest };
}

export function query(name, schema, description) {
  return { name, in: 'query', required: false, description, schema };
}

function jsonResponse(description, schema, headers = []) {
  return {
    description,
    headers: Object.fromEntries(['X-Request-Id', ...headers].map((h) => [h, headerRef(h)])),
    content: { 'application/json': { schema } },
  };
}

/**
 * A response in the success envelope.
 * @param {object} data - schema of the "data" field
 * @param {{ status?: number, description: string, paginated?: boolean, headers?: string[] }} options
 */
export function success(data, { status = 200, description, paginated = false, headers }) {
  const envelope = object({
    success: { type: 'boolean', const: true },
    message: { type: 'string' },
    data,
    ...(paginated && { meta: ref('PaginationMeta') }),
  });
  return { [status]: jsonResponse(description, envelope, headers) };
}

export function errorResponse(description, headers) {
  return jsonResponse(description, ref('ErrorResponse'), headers);
}

const CSRF_DESCRIPTION =
  '`FORBIDDEN`: the `X-Requested-With` header is missing, or the `Origin` header is not allowed';

// The errors that follow from how an operation is protected and what it does.
function commonErrors({ access, unsafe, database }) {
  const errors = {};
  const forbidden = [];

  if (access.roles) {
    errors[401] = errorResponse('`UNAUTHENTICATED`: missing, invalid or expired access cookie');
  }
  if (access.roleGuard) {
    forbidden.push('`FORBIDDEN`: the role of the user may not perform this operation');
  }
  if (unsafe) {
    forbidden.push(CSRF_DESCRIPTION);
    // The body is read before any route runs, even by operations that take none.
    errors[400] = errorResponse('`VALIDATION_ERROR`: the request body cannot be read');
    errors[413] = errorResponse('`PAYLOAD_TOO_LARGE`: the request body exceeds the size limit');
    errors[415] = errorResponse('`VALIDATION_ERROR`: unsupported body charset or encoding');
  }
  if (forbidden.length > 0) {
    errors[403] = errorResponse(forbidden.join('. '));
  }
  if (database) {
    errors[500] = errorResponse('`INTERNAL_ERROR`: unexpected server error');
    // Only some database failures are mapped to 503; the others are answered with 500.
    errors[503] = errorResponse(
      '`SERVICE_UNAVAILABLE`: the database could not serve the request. Some transient ' +
        'failures are reported as `INTERNAL_ERROR` instead',
    );
  }
  return errors;
}

/**
 * Builds one operation object.
 * @param {object} options
 * @param {string} options.tag
 * @param {string} options.summary
 * @param {string} [options.description]
 * @param {object} options.access - one of ACCESS
 * @param {boolean} [options.unsafe] - a state-changing method, subject to the CSRF check
 * @param {boolean} [options.database] - false for operations that cannot fail on the database
 * @param {object[]} [options.parameters]
 * @param {object} [options.body] - schema of the required JSON request body
 * @param {object} options.responses - success responses, from success()
 * @param {Record<number, string>} [options.errors] - descriptions of operation-specific errors
 */
export function operation({
  tag,
  summary,
  description,
  access,
  unsafe = false,
  database = true,
  parameters = [],
  body,
  responses,
  errors = {},
}) {
  const allParameters = [...(unsafe ? [parameterRef('CsrfHeader')] : []), ...parameters];
  const specificErrors = Object.fromEntries(
    Object.entries(errors).map(([status, text]) => [status, errorResponse(text)]),
  );

  return {
    tags: [tag],
    summary,
    ...(description && { description }),
    security: access.security,
    ...(access.roles && { 'x-roles': [...access.roles] }),
    ...(allParameters.length > 0 && { parameters: allParameters }),
    ...(body && {
      requestBody: { required: true, content: { 'application/json': { schema: body } } },
    }),
    responses: { ...responses, ...commonErrors({ access, unsafe, database }), ...specificErrors },
  };
}
