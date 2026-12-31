import { Router } from 'express';
import {
  getOverview,
  getDepartmentDistribution,
  getJoiningTrends,
  getRecentEmployees,
} from '../controllers/dashboard.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validate } from '../middleware/validate.js';
import {
  joiningTrendsQuerySchema,
  recentEmployeesQuerySchema,
} from '../validators/dashboard.validator.js';

const router = Router();

router.use(authenticate);

// Authorization runs ahead of validation, so that callers without access learn
// nothing about what a valid request looks like.
const canView = authorizeRoles('ADMIN', 'HR');

router.get('/overview', canView, getOverview);
router.get('/department-distribution', canView, getDepartmentDistribution);
router.get(
  '/joining-trends',
  canView,
  validate({ query: joiningTrendsQuerySchema }),
  getJoiningTrends,
);
router.get(
  '/recent-employees',
  canView,
  validate({ query: recentEmployeesQuerySchema }),
  getRecentEmployees,
);

export default router;
