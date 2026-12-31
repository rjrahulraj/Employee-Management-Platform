import { Router } from 'express';
import healthRoutes from './health.routes.js';
import { createAuthRouter } from './auth.routes.js';
import userRoutes from './user.routes.js';
import departmentRoutes from './department.routes.js';
import employeeRoutes from './employee.routes.js';
import dashboardRoutes from './dashboard.routes.js';
import auditRoutes from './audit.routes.js';
import { csrfProtection } from '../middleware/csrfProtection.js';

/** Builds the /api/v1 router. Called once per app instance. */
export function createApiRouter() {
  const router = Router();

  // csrfProtection (Feature 03, spec section 8) runs before any feature
  // router so every state-changing /api/v1 request is covered. It only
  // rejects unsafe methods lacking the CSRF header/origin check; a mutating
  // request to an undefined path without that header is correctly treated
  // as a CSRF violation (403) rather than falling through to notFound (404) —
  // callers must always send the required header regardless of whether the
  // target route exists.
  router.use(csrfProtection);

  router.use('/health', healthRoutes);
  router.use('/auth', createAuthRouter());
  router.use('/users', userRoutes);
  router.use('/departments', departmentRoutes);
  router.use('/employees', employeeRoutes);
  router.use('/dashboard', dashboardRoutes);
  router.use('/audit-logs', auditRoutes);

  return router;
}
