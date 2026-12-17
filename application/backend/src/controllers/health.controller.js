import { sendSuccess, sendError } from '../utils/response.js';
import { checkDatabaseReady } from '../services/health.service.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/**
 * GET /api/v1/health
 * Liveness check — no auth, no DB. Contract is frozen by spec 01.
 */
export function getHealth(_req, res) {
  sendSuccess(res, {
    message: 'Service is healthy',
    data: {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  });
}

/**
 * GET /api/v1/health/ready
 * Readiness check — verifies DB connectivity with a 2 s timeout.
 */
export async function getReady(req, res) {
  const isReady = await checkDatabaseReady();

  if (isReady) {
    return sendSuccess(res, {
      message: 'Service is ready',
      data: { status: 'ready' },
    });
  }

  return sendError(res, {
    status: HTTP_STATUS.SERVICE_UNAVAILABLE,
    code: ERROR_CODES.SERVICE_UNAVAILABLE,
    message: 'Service is not ready',
    requestId: req.requestId,
  });
}
