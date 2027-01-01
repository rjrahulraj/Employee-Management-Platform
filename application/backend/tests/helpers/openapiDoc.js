import { readFileSync } from 'fs';
import { expect } from 'vitest';
import { createApiRouter } from '../../src/routes/index.js';

/**
 * Helpers for the Feature 11 OpenAPI suites. The document is only read through
 * HTTP, so no name or location of the module that builds it is assumed.
 */

export const OPENAPI_URL = '/api/v1/openapi.json';

/** Implemented endpoints that are not registered by the routers of routes/index.js. */
export const ROUTES_OUTSIDE_FEATURE_ROUTERS = [
  'GET /api/v1/openapi.json',
  'GET /health/live',
  'GET /health/ready',
];

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

/** Fetches the document and fails with a readable message when it is not served. */
export async function fetchDocument(api) {
  const res = await api.get(OPENAPI_URL);
  expect(res.status, `GET ${OPENAPI_URL}: ${JSON.stringify(res.body)}`).toBe(200);
  return res.body;
}

// ---------------------------------------------------------------------------
// Implemented routes, read from the real Express routers
// ---------------------------------------------------------------------------

function toDocumentRoutes(prefix, route) {
  const path = `/api/v1${prefix}${route.path}`.replace(/\/+$/, '').replace(/:(\w+)/g, '{$1}');
  return Object.keys(route.methods)
    .filter((method) => method !== '_all')
    .map((method) => `${method.toUpperCase()} ${path}`);
}

/**
 * Every "METHOD /path" registered under /api/v1, in OpenAPI path syntax.
 * Express does not keep mount paths, so the candidates are the literals passed to
 * router.use() in routes/index.js, each confirmed against the mounted layer.
 */
export function apiRouterRoutes() {
  const source = readFileSync(new URL('../../src/routes/index.js', import.meta.url), 'utf8');
  const prefixes = [...source.matchAll(/router\.use\(\s*['"`](\/[^'"`]*)['"`]/g)].map((m) => m[1]);
  const routes = [];

  for (const layer of createApiRouter().stack) {
    if (layer.route) {
      routes.push(...toDocumentRoutes('', layer.route));
      continue;
    }
    if (!layer.handle?.stack) continue; // plain middleware

    const prefix = layer.slash ? '' : prefixes.find((p) => layer.match(p)?.path === p);
    if (prefix === undefined) {
      throw new Error('A router is mounted under a prefix not found in src/routes/index.js');
    }
    for (const inner of layer.handle.stack) {
      if (inner.handle?.stack) {
        throw new Error('Nested routers are not supported: extend tests/helpers/openapiDoc.js');
      }
      if (inner.route) routes.push(...toDocumentRoutes(prefix, inner.route));
    }
  }

  return routes;
}

export function implementedRoutes() {
  return [...new Set([...apiRouterRoutes(), ...ROUTES_OUTSIDE_FEATURE_ROUTERS])].sort();
}

// ---------------------------------------------------------------------------
// Document navigation
// ---------------------------------------------------------------------------

export function documentedRoutes(doc) {
  return Object.entries(doc.paths ?? {})
    .flatMap(([path, item]) =>
      HTTP_METHODS.filter((method) => item[method]).map(
        (method) => `${method.toUpperCase()} ${path}`,
      ),
    )
    .sort();
}

/** Follows local $ref pointers. */
export function deref(doc, node) {
  let current = node;
  while (current?.$ref) {
    current = current.$ref
      .replace(/^#\//, '')
      .split('/')
      .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
      .reduce((target, part) => target?.[part], doc);
  }
  return current;
}

/** The operation object for a "METHOD /path" key; fails when it is not documented. */
export function operation(doc, route) {
  const [method, path] = route.split(' ');
  const found = doc.paths?.[path]?.[method.toLowerCase()];
  expect(found, `${route} is not documented`).toBeDefined();
  return found;
}

/** Parameters of one operation, including those declared on its path item. */
export function parameters(doc, route) {
  const op = operation(doc, route);
  const pathItem = doc.paths[route.split(' ')[1]];
  const byKey = new Map();
  for (const raw of [...(pathItem.parameters ?? []), ...(op.parameters ?? [])]) {
    const parameter = deref(doc, raw);
    byKey.set(`${parameter.in}:${parameter.name}`, parameter);
  }
  return [...byKey.values()];
}

export function effectiveSecurity(doc, route) {
  return operation(doc, route).security ?? doc.security ?? [];
}

/** A schema with $ref resolved and allOf members merged into one object. */
export function flatten(doc, schema) {
  const resolved = deref(doc, schema) ?? {};
  if (!resolved.allOf) return resolved;

  return resolved.allOf.reduce(
    (merged, member) => {
      const part = flatten(doc, member);
      return {
        ...merged,
        ...part,
        properties: { ...merged.properties, ...part.properties },
        required: [...(merged.required ?? []), ...(part.required ?? [])],
      };
    },
    { ...resolved, allOf: undefined },
  );
}

export function requestSchema(doc, route) {
  const body = deref(doc, operation(doc, route).requestBody);
  const schema = body?.content?.['application/json']?.schema;
  expect(schema, `${route} documents no JSON request body`).toBeDefined();
  return flatten(doc, schema);
}

export function responseSchema(doc, route, status) {
  const response = deref(doc, operation(doc, route).responses?.[status]);
  expect(response, `${route} does not document status ${status}`).toBeDefined();
  const schema = response.content?.['application/json']?.schema;
  expect(schema, `${route} ${status} documents no JSON schema`).toBeDefined();
  return schema;
}

// ---------------------------------------------------------------------------
// Response conformance
// ---------------------------------------------------------------------------

function hasType(type, value) {
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'object')
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeof value === type;
}

/**
 * Lists the ways a real response value differs from its documented schema:
 * undocumented fields, missing required fields, wrong types and enum values.
 * Only the "metadata" field of audit records may be a free-form object.
 * @returns {string[]} empty when the value conforms
 */
export function shapeErrors(doc, schema, value, at = 'body') {
  const resolved = flatten(doc, schema);

  const branches = resolved.oneOf ?? resolved.anyOf;
  if (branches) {
    const results = branches.map((branch) => shapeErrors(doc, branch, value, at));
    if (results.some((errors) => errors.length === 0)) return [];
    return results.sort((a, b) => a.length - b.length)[0];
  }

  const types = resolved.type === undefined ? [] : [resolved.type].flat();
  if (types.length > 0 && !types.some((type) => hasType(type, value))) {
    return [`${at}: expected ${types.join('|')}, got ${JSON.stringify(value)}`];
  }
  if (resolved.enum && !resolved.enum.includes(value)) {
    return [`${at}: ${JSON.stringify(value)} is not in the documented enum`];
  }
  if (value === null || typeof value !== 'object') return [];

  if (Array.isArray(value)) {
    if (value.length > 0 && !resolved.items) return [`${at}: array items are not documented`];
    return value.flatMap((item, index) =>
      shapeErrors(doc, resolved.items, item, `${at}[${index}]`),
    );
  }

  const { properties, additionalProperties, required = [] } = resolved;
  if (!properties) {
    if (at.endsWith('.metadata') || additionalProperties === true) return [];
    if (additionalProperties) {
      return Object.entries(value).flatMap(([key, item]) =>
        shapeErrors(doc, additionalProperties, item, `${at}.${key}`),
      );
    }
    return Object.keys(value).length > 0 ? [`${at}: object fields are not documented`] : [];
  }

  const missing = required.filter((key) => !(key in value));
  return [
    ...missing.map((key) => `${at}.${key}: documented as required but absent`),
    ...Object.entries(value).flatMap(([key, item]) =>
      key in properties
        ? shapeErrors(doc, properties[key], item, `${at}.${key}`)
        : [`${at}.${key}: not documented`],
    ),
  ];
}
