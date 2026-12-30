import { Router } from 'express';
import {
  createUser,
  listUsers,
  getUser,
  updateUser,
  updateUserStatus,
} from '../controllers/user.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validate } from '../middleware/validate.js';
import {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
  userIdParamsSchema,
} from '../validators/user.validator.js';

const router = Router();

// ADMIN only. Applied to the whole router, ahead of validation, so that other
// callers learn nothing about what a valid request looks like.
router.use(authenticate, authorizeRoles('ADMIN'));

router.post('/', validate({ body: createUserSchema }), createUser);
router.get('/', validate({ query: listUsersQuerySchema }), listUsers);
router.get('/:id', validate({ params: userIdParamsSchema }), getUser);
router.patch('/:id', validate({ params: userIdParamsSchema, body: updateUserSchema }), updateUser);
router.patch(
  '/:id/status',
  validate({ params: userIdParamsSchema, body: updateUserStatusSchema }),
  updateUserStatus,
);

export default router;
