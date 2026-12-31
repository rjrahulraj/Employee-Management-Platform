import * as dashboardService from '../services/dashboard.service.js';
import { sendSuccess } from '../utils/response.js';

/** GET /api/v1/dashboard/overview */
export async function getOverview(_req, res) {
  const overview = await dashboardService.getOverview();
  sendSuccess(res, { message: 'Dashboard overview retrieved successfully', data: overview });
}

/** GET /api/v1/dashboard/department-distribution */
export async function getDepartmentDistribution(_req, res) {
  const distribution = await dashboardService.getDepartmentDistribution();
  sendSuccess(res, {
    message: 'Department distribution retrieved successfully',
    data: distribution,
  });
}

/** GET /api/v1/dashboard/joining-trends */
export async function getJoiningTrends(req, res) {
  const trends = await dashboardService.getJoiningTrends(req.query);
  sendSuccess(res, { message: 'Joining trends retrieved successfully', data: trends });
}

/** GET /api/v1/dashboard/recent-employees */
export async function getRecentEmployees(req, res) {
  const employees = await dashboardService.getRecentEmployees(req.query.limit);
  sendSuccess(res, { message: 'Recent employees retrieved successfully', data: employees });
}
