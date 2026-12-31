import { Router } from 'express';
import {
  createDepartment,
  listDepartments,
  getDepartment,
  updateDepartment,
  updateDepartmentStatus,
} from '../controllers/department.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validate } from '../middleware/validate.js';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  listDepartmentsQuerySchema,
  departmentIdParamsSchema,
} from '../validators/department.validator.js';

const router = Router();

router.use(authenticate);

// Authorization runs ahead of validation, so that callers without access learn
// nothing about what a valid request looks like.
const canView = authorizeRoles('ADMIN', 'HR');
const canModify = authorizeRoles('ADMIN');

router.post('/', canModify, validate({ body: createDepartmentSchema }), createDepartment);
router.get('/', canView, validate({ query: listDepartmentsQuerySchema }), listDepartments);
router.get('/:id', canView, validate({ params: departmentIdParamsSchema }), getDepartment);
router.patch(
  '/:id',
  canModify,
  validate({ params: departmentIdParamsSchema, body: updateDepartmentSchema }),
  updateDepartment,
);
router.patch(
  '/:id/status',
  canModify,
  validate({ params: departmentIdParamsSchema, body: updateDepartmentStatusSchema }),
  updateDepartmentStatus,
);

export default router;
