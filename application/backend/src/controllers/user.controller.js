import * as userService from '../services/user.service.js';
import { sendSuccess } from '../utils/response.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/** POST /api/v1/users */
export async function createUser(req, res) {
  const user = await userService.createUser(req.body, req.user.id);
  sendSuccess(res, {
    statusCode: HTTP_STATUS.CREATED,
    message: 'User created successfully',
    data: user,
  });
}

/** GET /api/v1/users */
export async function listUsers(req, res) {
  const { users, meta } = await userService.listUsers(req.query);
  sendSuccess(res, { message: 'Users retrieved successfully', data: users, meta });
}

/** GET /api/v1/users/:id */
export async function getUser(req, res) {
  const user = await userService.getUser(req.params.id);
  sendSuccess(res, { message: 'User retrieved successfully', data: user });
}

/** PATCH /api/v1/users/:id */
export async function updateUser(req, res) {
  const user = await userService.updateUser(req.params.id, req.body, req.user.id);
  sendSuccess(res, { message: 'User updated successfully', data: user });
}

/** PATCH /api/v1/users/:id/status */
export async function updateUserStatus(req, res) {
  const user = await userService.setUserStatus(req.params.id, req.body.isActive, req.user.id);
  sendSuccess(res, { message: 'User status updated successfully', data: user });
}
