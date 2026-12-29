import { Router } from 'express';
import healthRoutes from './health.routes.js';
import { csrfProtection } from '../middleware/csrfProtection.js';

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

export default router;
