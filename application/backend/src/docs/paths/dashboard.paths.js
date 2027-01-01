import { ACCESS, arrayOf, operation, query, ref, success } from '../helpers.js';

const tag = 'Dashboard';
const access = ACCESS.ADMIN_OR_HR;
const invalidQuery = '`VALIDATION_ERROR`: invalid query parameter';

const date = { type: 'string', format: 'date' };

export const dashboardPaths = {
  '/api/v1/dashboard/overview': {
    get: operation({
      tag,
      summary: 'Employee, department and user counts',
      access,
      responses: success(ref('DashboardOverview'), { description: 'Current counts' }),
    }),
  },
  '/api/v1/dashboard/department-distribution': {
    get: operation({
      tag,
      summary: 'Employees per active department, ordered by name',
      access,
      responses: success(arrayOf(ref('DepartmentHeadcount')), {
        description: 'Active departments, including empty ones',
      }),
    }),
  },
  '/api/v1/dashboard/joining-trends': {
    get: operation({
      tag,
      summary: 'Employees who joined per month or year',
      access,
      parameters: [
        query('from', date, 'First joining date, inclusive; not later than to'),
        query('to', date, 'Last joining date, inclusive'),
        query('groupBy', { type: 'string', enum: ['month', 'year'], default: 'month' }, 'Period'),
      ],
      responses: success(arrayOf(ref('JoiningTrend')), {
        description: 'Oldest period first; periods without joins are omitted',
      }),
      errors: { 400: invalidQuery },
    }),
  },
  '/api/v1/dashboard/recent-employees': {
    get: operation({
      tag,
      summary: 'Most recently created employee records',
      access,
      parameters: [
        query('limit', { type: 'integer', minimum: 1, maximum: 20, default: 5 }, 'How many'),
      ],
      responses: success(arrayOf(ref('Employee')), { description: 'Newest first' }),
      errors: { 400: invalidQuery },
    }),
  },
};
