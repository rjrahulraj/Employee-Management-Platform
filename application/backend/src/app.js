import express from 'express';
import cookieParser from 'cookie-parser';
import { requestId } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { securityHeaders, corsMiddleware } from './middleware/security.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';
import { createDocsRouter } from './routes/docs.routes.js';
import { rootHealthRouter } from './routes/health.routes.js';
import config from './config/index.js';

/**
 * Builds and returns the Express application without binding to a port.
 * Tests import this directly via Supertest.
 *
 * Middleware order (FR3):
 *   requestId → requestLogger → securityHeaders → cors →
 *   cookieParser → bodyParser → docs, /health, routes(/api/v1) → 404 → errorHandler
 */
export function createApp() {
  const app = express();

  // Trust proxy for correct IP/protocol when behind ALB
  if (config.TRUST_PROXY !== 'false') {
    app.set('trust proxy', config.TRUST_PROXY === 'true' ? true : Number(config.TRUST_PROXY));
  }

  // Assign/validate request ID and echo in response header
  app.use(requestId);

  // Structured JSON request logging
  app.use(requestLogger);

  // Security headers (helmet) + CORS
  app.use(securityHeaders());
  app.use(corsMiddleware());

  // Parses cookies so authenticate()/csrfProtection can read the auth cookies
  app.use(cookieParser());

  // JSON body parser with size limit
  app.use(express.json({ limit: config.BODY_LIMIT }));

  // When disabled, the documentation URLs fall through to the standard 404.
  if (config.API_DOCS_ENABLED) {
    app.use(createDocsRouter());
  }

  app.use('/health', rootHealthRouter);

  // Feature routes
  app.use('/api/v1', createApiRouter());

  // 404 for unmatched routes
  app.use(notFound);

  // Central error handler (must be last, with 4 params)
  app.use(errorHandler);

  return app;
}
