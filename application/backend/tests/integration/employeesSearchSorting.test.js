import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../helpers/db.js';
import { employeeData } from '../helpers/departmentsApi.js';
import { setupEmployeeSearch, expectPage, idsOf } from '../helpers/employeeSearchApi.js';

/** GET /api/v1/employees sorting and pagination: FR6, FR7, FR9, AC4 to AC7, AC10. */

let ctx;

beforeEach(async () => {
  ctx = await setupEmployeeSearch();
});

describe('sorting by each approved field (AC5)', () => {
  // Each field puts the four rows in a different order, and none of those orders
  // (or their reverses) is the insertion order or another field's order.
  const ROWS = {
    a: ['Charlie', 'Baker', 'EMP-4', '2021-01-01', '2024-04-01'],
    b: ['Alice', 'Dunn', 'EMP-3', '2020-01-01', '2024-02-01'],
    c: ['Dave', 'Clark', 'EMP-1', '2023-01-01', '2024-01-01'],
    d: ['Bob', 'Adams', 'EMP-2', '2022-01-01', '2024-03-01'],
  };
  const ASCENDING = {
    firstName: ['b', 'd', 'a', 'c'],
    lastName: ['d', 'a', 'c', 'b'],
    employeeCode: ['c', 'd', 'b', 'a'],
    // Stored in the joiningDate column.
    dateOfJoining: ['b', 'a', 'd', 'c'],
    createdAt: ['c', 'b', 'd', 'a'],
  };
  const FIELDS = Object.keys(ASCENDING);
  let ids;

  beforeEach(async () => {
    ids = {};
    for (const [key, row] of Object.entries(ROWS)) {
      const [firstName, lastName, employeeCode, joiningDate, createdAt] = row;
      const employee = await ctx.seed({
        firstName,
        lastName,
        employeeCode,
        joiningDate: new Date(joiningDate),
        createdAt: new Date(createdAt),
      });
      ids[key] = employee.id;
    }
  });

  async function expectOrder(query, keys) {
    const res = await ctx.list(query);

    expectPage(res, { page: 1, limit: 10, total: 4, totalPages: 1 });
    expect(idsOf(res)).toEqual(keys.map((key) => ids[key]));
  }

  const descending = (field) => [...ASCENDING[field]].reverse();

  it.each(FIELDS)('sorts by %s ascending', async (sortBy) => {
    await expectOrder({ sortBy, sortOrder: 'asc' }, ASCENDING[sortBy]);
  });

  it.each(FIELDS)('sorts by %s descending', async (sortBy) => {
    await expectOrder({ sortBy, sortOrder: 'desc' }, descending(sortBy));
  });

  it.each(FIELDS)('defaults to descending for sortBy=%s', async (sortBy) => {
    await expectOrder({ sortBy }, descending(sortBy));
  });

  it('defaults to createdAt when only sortOrder is given', async () => {
    await expectOrder({ sortOrder: 'asc' }, ASCENDING.createdAt);
  });

  it('keeps the previous order when neither is given (AC10)', async () => {
    await expectOrder({}, descending('createdAt'));
  });

  it('sorts before paginating', async () => {
    const res = await ctx.list({ sortBy: 'firstName', sortOrder: 'asc', limit: 1, page: 3 });

    expectPage(res, { page: 3, limit: 1, total: 4, totalPages: 4 });
    expect(idsOf(res)).toEqual([ids.a]);
  });
});

describe('tie-breaker is id ascending in both directions (AC6)', () => {
  const idFor = (digit) => `${digit.repeat(8)}-1111-4111-8111-111111111111`;
  const LOW = ['2', '4', '6'];
  const HIGH = ['1', '3', '5'];
  // Within each group this agrees with id order in neither direction, so that
  // createdAt cannot stand in as the tie-breaker.
  const CREATED = { 1: '05', 2: '02', 3: '04', 4: '01', 5: '06', 6: '03' };
  const VALUES = {
    firstName: ['firstName', 'Alpha', 'Bravo'],
    lastName: ['lastName', 'Alpha', 'Bravo'],
    dateOfJoining: ['joiningDate', new Date('2021-01-01'), new Date('2022-01-01')],
    createdAt: ['createdAt', new Date('2021-01-01'), new Date('2022-01-01')],
  };

  async function seedTies(sortBy) {
    const [column, low, high] = VALUES[sortBy];
    for (const digit of ['5', '2', '6', '1', '4', '3']) {
      await ctx.seed({
        id: idFor(digit),
        createdAt: new Date(`2024-${CREATED[digit]}-01`),
        [column]: LOW.includes(digit) ? low : high,
      });
    }
  }

  describe.each(Object.keys(VALUES))('sortBy=%s', (sortBy) => {
    it.each([
      ['asc', [...LOW, ...HIGH]],
      ['desc', [...HIGH, ...LOW]],
    ])('is stable across pages when sorted %s', async (sortOrder, digits) => {
      await seedTies(sortBy);

      const first = await ctx.list({ sortBy, sortOrder, limit: 4, page: 1 });
      const second = await ctx.list({ sortBy, sortOrder, limit: 4, page: 2 });

      expectPage(first, { page: 1, limit: 4, total: 6, totalPages: 2 });
      expectPage(second, { page: 2, limit: 4, total: 6, totalPages: 2 });
      expect([...idsOf(first), ...idsOf(second)]).toEqual(digits.map(idFor));
    });
  });
});

describe('pagination of filtered results (AC4)', () => {
  let matching;

  beforeEach(async () => {
    matching = [];
    for (let index = 0; index < 12; index += 1) {
      matching.push((await ctx.seed({ designation: 'Analyst' })).id);
    }
    for (let index = 0; index < 5; index += 1) await ctx.seed();
  });

  const query = { designation: 'Analyst' };

  it('keeps the default page size of 10 and counts only the matches', async () => {
    const res = await ctx.list(query);

    expectPage(res, { page: 1, limit: 10, total: 12, totalPages: 2 });
    expect(res.body.data).toHaveLength(10);
  });

  it('returns every match exactly once across pages', async () => {
    const seen = [];

    for (const [page, length] of [
      [1, 5],
      [2, 5],
      [3, 2],
    ]) {
      const res = await ctx.list({ ...query, limit: 5, page });
      expectPage(res, { page, limit: 5, total: 12, totalPages: 3 });
      expect(res.body.data).toHaveLength(length);
      seen.push(...idsOf(res));
    }

    expect(seen.sort()).toEqual([...matching].sort());
  });

  it('returns an empty page beyond the results with the filtered totals', async () => {
    const res = await ctx.list({ ...query, limit: 5, page: 4 });

    expectPage(res, { page: 4, limit: 5, total: 12, totalPages: 3 });
    expect(res.body.data).toEqual([]);
  });

  it('reports zero pages on a later page when nothing matches', async () => {
    const res = await ctx.list({ designation: 'Nobody', page: 3 });

    expectPage(res, { page: 3, limit: 10, total: 0, totalPages: 0 });
    expect(res.body.data).toEqual([]);
  });
});

describe('everything together', () => {
  it('searches, filters, sorts and paginates in one request', async () => {
    const base = { designation: 'Analyst', joiningDate: new Date('2024-06-01') };
    for (const lastName of ['Nova-C', 'Nova-A', 'Nova-E', 'Nova-B', 'Nova-D']) {
      await ctx.seed({ ...base, lastName });
    }
    // Each fails one condition, and would change page 2 if that condition were ignored.
    await ctx.seed({ ...base, lastName: 'Nova-BA', status: 'INACTIVE' });
    await ctx.seed({ ...base, lastName: 'Nova-BB', designation: 'Manager' });
    await ctx.seed({ ...base, lastName: 'Nova-BC', joiningDate: new Date('2023-01-01') });
    await ctx.seed({ ...base, lastName: 'Aaron' });

    const res = await ctx.list({
      search: 'nova',
      departmentId: ctx.department.id,
      isActive: 'true',
      designation: 'analyst',
      dateFrom: '2024-01-01',
      dateTo: '2024-12-31',
      sortBy: 'lastName',
      sortOrder: 'asc',
      page: 2,
      limit: 2,
    });

    expectPage(res, { page: 2, limit: 2, total: 5, totalPages: 3 });
    expect(res.body.data.map((employee) => employee.lastName)).toEqual(['Nova-C', 'Nova-D']);
  });
});

describe('a result set larger than the maximum page (AC4, AC7)', () => {
  it('caps the page at 100 and reaches the rest on page 2', async () => {
    const rows = (count, firstName) =>
      Array.from({ length: count }, () => employeeData(ctx.department.id, { firstName }));
    await prisma.employee.createMany({ data: [...rows(105, 'Bulk'), ...rows(5, 'Other')] });

    const first = await ctx.list({ search: 'bulk', limit: 100 });
    const second = await ctx.list({ search: 'bulk', limit: 100, page: 2 });

    expectPage(first, { page: 1, limit: 100, total: 105, totalPages: 2 });
    expectPage(second, { page: 2, limit: 100, total: 105, totalPages: 2 });
    expect(first.body.data).toHaveLength(100);
    expect(second.body.data).toHaveLength(5);
    expect(new Set([...idsOf(first), ...idsOf(second)]).size).toBe(105);
  });
});
