import * as employeeService from '../services/employee.service.js';
import { sendSuccess } from '../utils/response.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/** POST /api/v1/employees */
export async function createEmployee(req, res) {
  const employee = await employeeService.createEmployee(req.body, req.user.id);
  sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: 'Employee created successfully',
    data: employee,
  });
}

/** GET /api/v1/employees */
export async function listEmployees(req, res) {
  const { employees, meta } = await employeeService.listEmployees(req.query);
  sendSuccess(res, { message: 'Employees retrieved successfully', data: employees, meta });
}

/** GET /api/v1/employees/:id */
export async function getEmployee(req, res) {
  const employee = await employeeService.getEmployee(req.params.id);
  sendSuccess(res, { message: 'Employee retrieved successfully', data: employee });
}

/** PATCH /api/v1/employees/:id */
export async function updateEmployee(req, res) {
  const employee = await employeeService.updateEmployee(req.params.id, req.body, req.user.id);
  sendSuccess(res, { message: 'Employee updated successfully', data: employee });
}

/** PATCH /api/v1/employees/:id/status */
export async function updateEmployeeStatus(req, res) {
  const employee = await employeeService.setEmployeeStatus(
    req.params.id,
    req.body.isActive,
    req.user.id,
  );
  sendSuccess(res, { message: 'Employee status updated successfully', data: employee });
}
