import { sendSuccess } from '../utils/response.js';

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
