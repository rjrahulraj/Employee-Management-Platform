import { Router } from 'express';
import {
  createEmployee,
  listEmployees,
  getEmployee,
  updateEmployee,
  updateEmployeeStatus,
} from '../controllers/employee.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validate } from '../middleware/validate.js';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  updateEmployeeStatusSchema,
  listEmployeesQuerySchema,
  employeeIdParamsSchema,
} from '../validators/employee.validator.js';

const router = Router();

router.use(authenticate);

// Authorization runs ahead of validation, so that callers without access learn
// nothing about what a valid request looks like.
const canManage = authorizeRoles('ADMIN', 'HR');

// There is deliberately no DELETE route: employees are deactivated, never removed.
router.post('/', canManage, validate({ body: createEmployeeSchema }), createEmployee);
router.get('/', canManage, validate({ query: listEmployeesQuerySchema }), listEmployees);
router.get('/:id', canManage, validate({ params: employeeIdParamsSchema }), getEmployee);
router.patch(
  '/:id',
  canManage,
  validate({ params: employeeIdParamsSchema, body: updateEmployeeSchema }),
  updateEmployee,
);
router.patch(
  '/:id/status',
  canManage,
  validate({ params: employeeIdParamsSchema, body: updateEmployeeStatusSchema }),
  updateEmployeeStatus,
);

export default router;
