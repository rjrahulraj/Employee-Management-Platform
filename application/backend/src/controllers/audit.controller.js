import * as auditService from '../services/audit.service.js';
import { sendSuccess } from '../utils/response.js';

/** GET /api/v1/audit-logs */
export async function listAuditLogs(req, res) {
  const { logs, meta } = await auditService.listAuditLogs(req.query);
  sendSuccess(res, { message: 'Audit logs retrieved successfully', data: logs, meta });
}
