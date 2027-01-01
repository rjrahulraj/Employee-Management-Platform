import { Router } from 'express';
import { getHealth, getReady } from '../controllers/health.controller.js';

const router = Router();
router.get('/', getHealth);
router.get('/ready', getReady);

/** Unversioned aliases for infrastructure probes, mounted at /health. */
export const rootHealthRouter = Router();
rootHealthRouter.get('/live', getHealth);
rootHealthRouter.get('/ready', getReady);

export default router;
