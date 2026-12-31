import { Router } from 'express';
import { listAuditLogs } from '../controllers/audit.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { authorizeRoles } from '../middleware/authorizeRoles.js';
import { validate } from '../middleware/validate.js';
import { listAuditLogsQuerySchema } from '../validators/audit.validator.js';

const router = Router();

// ADMIN only, ahead of validation. Read-only on purpose: audit records are
// append-only, so there are no write routes.
router.use(authenticate, authorizeRoles('ADMIN'));

router.get('/', validate({ query: listAuditLogsQuerySchema }), listAuditLogs);

export default router;
