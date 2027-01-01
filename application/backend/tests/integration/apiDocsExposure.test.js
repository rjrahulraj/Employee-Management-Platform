import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api } from '../helpers/app.js';
import { createFreshApi, restoreFreshApps, expectError } from '../helpers/authApi.js';
import { OPENAPI_URL, fetchDocument } from '../helpers/openapiDoc.js';

/**
 * Availability of the API documentation (Feature 11): the JSON document, Swagger
 * UI, and the per-environment exposure policy.
 */

const DOCS_URLS = [
  OPENAPI_URL,
  '/api/docs',
  '/api/docs/',
  '/api/docs/swagger-ui-bundle.js',
  '/api/docs/swagger-ui-init.js',
];

// The init script is sent as application/javascript, which supertest does not read as text.
function asText(res, done) {
  let text = '';
  res.setEncoding('utf8');
  res.on('data', (chunk) => {
    text += chunk;
  });
  res.on('end', () => done(null, text));
}

const getPage = (client) => client.get('/api/docs').redirects(3);
const getScript = (client, url) => client.get(url).buffer(true).parse(asText);

describe('GET /api/v1/openapi.json', () => {
  it('returns the raw OpenAPI 3.1 document without authentication', async () => {
    const doc = await fetchDocument(api);

    expect(doc.openapi).toMatch(/^3\.1\.\d+$/);
    expect(doc.info.title).toBeTypeOf('string');
    expect(doc.info.version).toBeTypeOf('string');
    // Not wrapped in the success envelope.
    expect(doc).not.toHaveProperty('success');
    expect(doc).not.toHaveProperty('data');
  });

  it('is served as JSON', async () => {
    const res = await api.get(OPENAPI_URL);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
  });
});

describe('Swagger UI at /api/docs', () => {
  it('serves the HTML page without authentication', async () => {
    const res = await getPage(api);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('id="swagger-ui"');
    expect(res.text).toContain('swagger-ui-bundle.js');
  });

  it('serves the Swagger UI bundle', async () => {
    const res = await getScript(api, '/api/docs/swagger-ui-bundle.js');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.body.length).toBeGreaterThan(1000);
  });

  it('points the UI at the API document', async () => {
    const res = await getScript(api, '/api/docs/swagger-ui-init.js');

    expect(res.status).toBe(200);
    // Either the document URL or the embedded document itself.
    expect(res.body).toMatch(/\/api\/v1\/openapi\.json|"openapi":\s*"3\.1/);
  });

  it('uses no inline script, which the content security policy would block', async () => {
    const res = await getPage(api);

    expect(res.status).toBe(200);
    const scripts = res.text.match(/<script\b[^>]*>/gi) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) {
      expect(tag).toMatch(/\ssrc=/i);
    }
  });

  it.each(['/api/docs/', '/api/docs/swagger-ui-bundle.js', OPENAPI_URL])(
    'keeps the Helmet headers on %s, without allowing inline scripts',
    async (url) => {
      const res = await getScript(api, url);

      expect(res.status).toBe(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-request-id']).toBeDefined();

      const csp = res.headers['content-security-policy'];
      expect(csp).toBeDefined();
      const directives = Object.fromEntries(
        csp.split(';').map((part) => {
          const [name, ...values] = part.trim().split(/\s+/);
          return [name, values];
        }),
      );
      const scriptSources = directives['script-src'] ?? directives['default-src'];
      expect(scriptSources).toContain("'self'");
      expect(scriptSources).not.toContain("'unsafe-inline'");
      expect(scriptSources).not.toContain("'unsafe-eval'");
    },
  );
});

describe('static files under /api/docs', () => {
  it.each([
    ['swagger-ui-init.js', 'javascript'],
    ['swagger-ui-bundle.js', 'javascript'],
    ['swagger-ui-standalone-preset.js', 'javascript'],
    ['swagger-ui.css', 'text/css'],
    ['favicon-16x16.png', 'image/png'],
    ['favicon-32x32.png', 'image/png'],
  ])('serves %s, which Swagger UI needs', async (file, type) => {
    const res = await api.get(`/api/docs/${file}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(type);
  });

  // Guards the allowlist and the relative URLs of the page: everything the page
  // asks for must still load from wherever /api/docs ends up serving it.
  it('serves every file that the HTML page refers to', async () => {
    const base = 'http://localhost';
    let pageUrl = '/api/docs';
    let page = await api.get(pageUrl);
    if (page.status >= 300 && page.status < 400) {
      pageUrl = new URL(page.headers.location, `${base}${pageUrl}`).pathname;
      page = await api.get(pageUrl);
    }
    expect(page.status).toBe(200);

    const references = [
      ...page.text.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']([^"']+)["']/gi),
    ].map((match) => new URL(match[1], `${base}${pageUrl}`).pathname);
    expect(references.length).toBeGreaterThan(0);
    for (const path of references) {
      expect(path.startsWith('/api/docs/'), path).toBe(true);
      expect((await api.get(path)).status, path).toBe(200);
    }
  });

  it.each([
    'index.html',
    'swagger-initializer.js',
    'README.md',
    'swagger-ui.js.map',
    'package.json',
    'package%2ejson',
    'swagger-ui-bundle.js.map',
    'swagger-ui.js',
    'swagger-ui-es-bundle.js',
    'oauth2-redirect.html',
    'oauth2-redirect.js',
    'index.css',
    'NOTICE',
    'LICENSE',
  ])('answers /api/docs/%s with the standard 404', async (file) => {
    const res = await api.get(`/api/docs/${file}`);

    expectError(res, 404, 'NOT_FOUND');
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.message).toBe('The requested resource was not found');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });
});

describe('documentation exposure policy', () => {
  // A developer's .env file must not refill the variables a case leaves unset.
  beforeEach(() => {
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
  });

  afterEach(async () => {
    vi.doUnmock('dotenv');
    await restoreFreshApps();
  });

  const appFor = (NODE_ENV, API_DOCS_ENABLED) =>
    createFreshApi({
      NODE_ENV,
      API_DOCS_ENABLED,
      COOKIE_SECURE: undefined,
      TRUST_PROXY: undefined,
      CORS_ORIGINS: undefined,
    });

  describe.each([
    ['development', undefined],
    ['test', undefined],
    ['production', 'true'],
  ])('NODE_ENV=%s, API_DOCS_ENABLED=%s', (nodeEnv, flag) => {
    it('serves the document and Swagger UI', async () => {
      const client = await appFor(nodeEnv, flag);

      const doc = await client.get(OPENAPI_URL);
      expect(doc.status).toBe(200);
      expect(doc.body.openapi).toMatch(/^3\.1\./);
      const page = await getPage(client);
      expect(page.status).toBe(200);
      expect(page.text).toContain('id="swagger-ui"');
    });
  });

  describe.each([
    ['production', undefined],
    ['production', 'false'],
    ['development', 'false'],
    ['test', 'false'],
  ])('NODE_ENV=%s, API_DOCS_ENABLED=%s', (nodeEnv, flag) => {
    it('answers every documentation URL with the standard 404', async () => {
      const client = await appFor(nodeEnv, flag);

      for (const url of DOCS_URLS) {
        const res = await client.get(url);
        expectError(res, 404, 'NOT_FOUND');
        expect(res.body.message, url).toBe('The requested resource was not found');
        expect(res.body.error.requestId, url).toBe(res.headers['x-request-id']);
      }
    });

    it('keeps serving the API', async () => {
      const client = await appFor(nodeEnv, flag);

      const res = await client.get('/api/v1/health');

      expect(res.status).toBe(200);
    });
  });
});
