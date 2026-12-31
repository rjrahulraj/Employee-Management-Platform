import * as departmentService from '../services/department.service.js';
import { sendSuccess } from '../utils/response.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/** POST /api/v1/departments */
export async function createDepartment(req, res) {
  const department = await departmentService.createDepartment(req.body, req.user.id);
  sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: 'Department created successfully',
    data: department,
  });
}

/** GET /api/v1/departments */
export async function listDepartments(req, res) {
  const { departments, meta } = await departmentService.listDepartments(req.query);
  sendSuccess(res, { message: 'Departments retrieved successfully', data: departments, meta });
}

/** GET /api/v1/departments/:id */
export async function getDepartment(req, res) {
  const department = await departmentService.getDepartment(req.params.id);
  sendSuccess(res, { message: 'Department retrieved successfully', data: department });
}

/** PATCH /api/v1/departments/:id */
export async function updateDepartment(req, res) {
  const department = await departmentService.updateDepartment(req.params.id, req.body, req.user.id);
  sendSuccess(res, { message: 'Department updated successfully', data: department });
}

/** PATCH /api/v1/departments/:id/status */
export async function updateDepartmentStatus(req, res) {
  const department = await departmentService.setDepartmentStatus(
    req.params.id,
    req.body.isActive,
    req.user.id,
  );
  sendSuccess(res, { message: 'Department status updated successfully', data: department });
}
