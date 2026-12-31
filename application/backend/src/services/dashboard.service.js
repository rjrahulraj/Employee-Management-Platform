import prisma from '../config/prisma.js';
import { ROLES } from '../constants/roles.js';
import { PUBLIC_EMPLOYEE_SELECT, toPublicEmployee } from './employee.service.js';

/**
 * Read-only dashboard statistics (Feature 09). Counting and grouping happen in
 * the database, so no request loads a whole table.
 */

// to_char patterns for each supported grouping.
const PERIOD_FORMATS = { month: 'YYYY-MM', year: 'YYYY' };

const sumCounts = (groups) => groups.reduce((sum, group) => sum + group._count._all, 0);

// Every figure comes from the same grouped result, so the three always add up
// even if records change while the dashboard is being built.
function summarize(groups, isActive) {
  const total = sumCounts(groups);
  const active = sumCounts(groups.filter(isActive));
  return { total, active, inactive: total - active };
}

/**
 * Current employee, department and user counts. User counts by role include
 * inactive users.
 */
export async function getOverview() {
  const [employees, departments, users] = await Promise.all([
    prisma.employee.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.department.groupBy({ by: ['isActive'], _count: { _all: true } }),
    prisma.user.groupBy({ by: ['role', 'status'], _count: { _all: true } }),
  ]);

  return {
    employees: summarize(employees, (group) => group.status === 'ACTIVE'),
    departments: summarize(departments, (group) => group.isActive),
    users: {
      ...summarize(users, (group) => group.status === 'ACTIVE'),
      // Built from the role list so that a role without users is reported as 0.
      byRole: Object.fromEntries(
        ROLES.map((role) => [role, sumCounts(users.filter((group) => group.role === role))]),
      ),
    },
  };
}

/**
 * Employee count of every active department, including empty ones, ordered by
 * name. Inactive employees are counted too.
 */
export async function getDepartmentDistribution() {
  const departments = await prisma.department.findMany({
    where: { isActive: true },
    select: { id: true, name: true, _count: { select: { employees: true } } },
    orderBy: { name: 'asc' },
  });

  return departments.map(({ id, name, _count }) => ({
    departmentId: id,
    departmentName: name,
    employeeCount: _count.employees,
  }));
}

/**
 * Number of employees, active or not, who joined in each month or year. Periods
 * without joins are omitted.
 *
 * Raw SQL because Prisma cannot group by part of a date. Values are bound as
 * parameters by the tagged template.
 *
 * @param {{ from?: string, to?: string, groupBy: keyof typeof PERIOD_FORMATS }} query -
 *   already validated; the date bounds are inclusive
 * @returns {Promise<{ period: string, count: number }[]>} oldest period first
 */
export function getJoiningTrends({ from = null, to = null, groupBy }) {
  // The casts to timestamp keep the database session's time zone out of the formatting.
  return prisma.$queryRaw`
    SELECT to_char(joining_date::timestamp, ${PERIOD_FORMATS[groupBy]}) AS period,
      COUNT(*)::int AS count
    FROM employees
    WHERE joining_date BETWEEN COALESCE(${from}::text::date, '-infinity')
      AND COALESCE(${to}::text::date, 'infinity')
    GROUP BY period
    ORDER BY period`;
}

/**
 * The most recently created employee records, active or not.
 * @param {number} limit - already validated
 */
export async function getRecentEmployees(limit) {
  const employees = await prisma.employee.findMany({
    select: PUBLIC_EMPLOYEE_SELECT,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: limit,
  });

  return employees.map(toPublicEmployee);
}
