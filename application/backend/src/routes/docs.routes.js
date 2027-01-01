import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiDocument } from '../docs/openapi.js';

const DOCUMENT_PATH = '/api/v1/openapi.json';
const UI_PATH = '/api/docs';

// Everything Swagger UI loads. The package directory holds much more (README,
// source maps, package.json), and a blocklist would miss encoded spellings of it.
const UI_FILES = new Set([
  '/', // the HTML page, and the redirect that adds its trailing slash
  '/swagger-ui-init.js',
  '/swagger-ui-bundle.js',
  '/swagger-ui-standalone-preset.js',
  '/swagger-ui.css',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
]);

// req.path is still percent-encoded, so only the exact names above get through.
// Anything else leaves this router and ends in the application's standard 404.
function allowUiFilesOnly(req, _res, next) {
  next(UI_FILES.has(req.path) ? undefined : 'router');
}

/**
 * Builds the API documentation routes: the raw OpenAPI document and Swagger UI.
 * Mounted at the application root, and only when API_DOCS_ENABLED is true.
 */
export function createDocsRouter() {
  const router = Router();
  const document = buildOpenApiDocument();
  const options = {
    swaggerUrl: DOCUMENT_PATH,
    customSiteTitle: document.info.title,
    // No calls to the external validator service.
    swaggerOptions: { validatorUrl: null },
  };

  router.get(DOCUMENT_PATH, (_req, res) => res.json(document));

  // serveFiles() rather than serve: the latter keeps its init script in state shared
  // by every app instance. All scripts are external files, so the Helmet CSP applies.
  router.use(UI_PATH, allowUiFilesOnly, ...swaggerUi.serveFiles(null, options));
  router.get(UI_PATH, swaggerUi.setup(null, options));

  return router;
}
