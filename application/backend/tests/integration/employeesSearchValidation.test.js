import { describe, it, expect, beforeEach } from 'vitest';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID } from '../helpers/usersApi.js';
import { setupEmployeeSearch, expectPage, idsOf } from '../helpers/employeeSearchApi.js';

/** GET /api/v1/employees query validation and allowlisting: FR7, FR10, AC5, AC8, AC10. */

let ctx;
let older;
let newer;

beforeEach(async () => {
  ctx = await setupEmployeeSearch();
  older = await ctx.seed({ createdAt: new Date('2024-01-01') });
  newer = await ctx.seed({ createdAt: new Date('2024-02-01'), status: 'INACTIVE' });
});

function expectInvalid(res, parameter) {
  expectError(res, 400, 'VALIDATION_ERROR');
  expect(res.body.data).toBeUndefined();
  expect(res.body.error.details.map((detail) => detail.field)).toContain(`query.${parameter}`);
  // Narrower than expectNoEmployeeInternals: a message may echo the rejected
  // value the caller sent, such as "joiningDate".
  expect(JSON.stringify(res.body)).not.toMatch(/prisma|SELECT |"stack"/i);
}

describe('empty parameters', () => {
  it.each([
    'departmentId',
    'isActive',
    'designation',
    'dateFrom',
    'dateTo',
    'sortBy',
    'sortOrder',
    'page',
    'limit',
  ])('returns 400 for an empty %s', async (parameter) => {
    expectInvalid(await ctx.listRaw(`${parameter}=`), parameter);
  });

  it('returns 400 for a whitespace-only designation', async () => {
    expectInvalid(await ctx.listRaw('designation=%20%20'), 'designation');
  });
});

describe('invalid values (AC5, AC8)', () => {
  it.each(['TRUE', 'True', 'FALSE', '1', '0', 'yes', 'null', 'true ', 'true,false'])(
    'returns 400 for isActive=%j',
    async (isActive) => {
      expectInvalid(await ctx.list({ isActive }), 'isActive');
    },
  );

  describe.each(['dateFrom', 'dateTo'])('%s', (parameter) => {
    it.each([
      '2026-02-30',
      '2025-02-29',
      '2026-13-01',
      '2026-01-00',
      '0000-01-01',
      '2026-1-5',
      '15-01-2026',
      '2026/01/15',
      '2026-01-15T00:00:00Z',
      'yesterday',
    ])('returns 400 for %j', async (value) => {
      expectInvalid(await ctx.list({ [parameter]: value }), parameter);
    });
  });

  it.each([
    'email',
    'id',
    'joiningDate',
    'updatedAt',
    'status',
    'designation',
    'department',
    'passwordHash',
    '__proto__',
    'constructor',
    'firstName,lastName',
    '-createdAt',
  ])('returns 400 for sortBy=%s', async (sortBy) => {
    expectInvalid(await ctx.list({ sortBy }), 'sortBy');
  });

  it.each(['up', 'ascending', 'descending', '1', '-1', 'asc,desc'])(
    'returns 400 for sortOrder=%s',
    async (sortOrder) => {
      expectInvalid(await ctx.list({ sortOrder }), 'sortOrder');
    },
  );
});

describe('repeated parameters', () => {
  it.each([
    ['search', 'search=a&search=b'],
    ['search', 'search=&search='],
    ['departmentId', `departmentId=${UNKNOWN_ID}&departmentId=${UNKNOWN_ID}`],
    ['isActive', 'isActive=true&isActive=false'],
    ['designation', 'designation=a&designation=b'],
    ['dateFrom', 'dateFrom=2024-01-01&dateFrom=2024-02-01'],
    ['dateTo', 'dateTo=2024-01-01&dateTo=2024-02-01'],
    ['sortBy', 'sortBy=firstName&sortBy=lastName'],
    ['sortOrder', 'sortOrder=asc&sortOrder=desc'],
  ])('returns 400 for a repeated %s (%s)', async (parameter, queryString) => {
    expectInvalid(await ctx.listRaw(queryString), parameter);
  });
});

describe('unknown parameters are ignored (AC10)', () => {
  it.each([
    'passwordHash=x',
    'status=INACTIVE',
    'firstName=Nobody',
    'email=nobody%40fixture.test',
    'where[status]=INACTIVE',
    'where%5BfirstName%5D=Nobody',
    'orderBy=email',
    'orderBy[passwordHash]=asc',
    'select[passwordHash]=true',
    'include=users',
    'skip=1&take=1',
  ])('lists as usual with %s', async (queryString) => {
    const res = await ctx.listRaw(queryString);

    // expectPage also proves that no extra field such as passwordHash appears.
    expectPage(res, { page: 1, limit: 10, total: 2, totalPages: 1 });
    expect(idsOf(res)).toEqual([newer.id, older.id]);
  });

  it('still applies the supported parameters sent along with them', async () => {
    const res = await ctx.listRaw('status=INACTIVE&orderBy=email&isActive=true');

    expectPage(res, { page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(idsOf(res)).toEqual([older.id]);
  });
});
