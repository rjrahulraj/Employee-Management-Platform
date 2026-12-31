import { describe, it, beforeEach } from 'vitest';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import { setupEmployeeSearch, expectMatches } from '../helpers/employeeSearchApi.js';

/** GET /api/v1/employees filters and their combination: FR2 to FR5, FR8, AC2, AC3. */

let ctx;

beforeEach(async () => {
  ctx = await setupEmployeeSearch();
});

describe('departmentId filter (FR2)', () => {
  // All letters, so that upper-casing it really changes it.
  const SALES_ID = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
  let sales;
  let inSales;

  beforeEach(async () => {
    sales = await createDepartment({ id: SALES_ID, name: 'Sales', isActive: false });
    inSales = [
      await ctx.seed({ departmentId: sales.id, status: 'INACTIVE' }),
      await ctx.seed({ departmentId: sales.id, status: 'INACTIVE' }),
    ];
    await ctx.seed();
  });

  it('returns only that department, even an inactive one', async () => {
    expectMatches(await ctx.list({ departmentId: SALES_ID }), inSales);
  });

  it('accepts an upper-case UUID', async () => {
    expectMatches(await ctx.list({ departmentId: SALES_ID.toUpperCase() }), inSales);
  });

  it('returns an empty list for a well-formed unknown id', async () => {
    expectMatches(await ctx.list({ departmentId: UNKNOWN_ID }), []);
  });

  it.each(['abc', '123', `${UNKNOWN_ID}0`, "' OR '1'='1"])(
    'returns 400 for the malformed id %j',
    async (departmentId) => {
      expectError(await ctx.list({ departmentId }), 400, 'VALIDATION_ERROR');
    },
  );
});

describe('isActive filter (FR3)', () => {
  let active;
  let inactive;

  beforeEach(async () => {
    active = [await ctx.seed(), await ctx.seed()];
    inactive = [await ctx.seed({ status: 'INACTIVE' })];
  });

  it('isActive=true returns only active employees', async () => {
    expectMatches(await ctx.list({ isActive: 'true' }), active);
  });

  it('isActive=false returns only inactive employees', async () => {
    expectMatches(await ctx.list({ isActive: 'false' }), inactive);
  });

  it('returns both when the filter is omitted', async () => {
    expectMatches(await ctx.list(), [...active, ...inactive]);
  });
});

describe('designation filter (FR4)', () => {
  let rows;

  beforeEach(async () => {
    rows = {
      title: await ctx.seed({ designation: 'Software Engineer' }),
      lower: await ctx.seed({ designation: 'software engineer' }),
      engineer: await ctx.seed({ designation: 'Engineer' }),
    };
    await ctx.seed({ designation: 'Senior Software Engineer' });
    await ctx.seed({ designation: 'Software Engineering' });
  });

  it.each([
    ['Software Engineer', ['title', 'lower']],
    ['SOFTWARE ENGINEER', ['title', 'lower']],
    ['  software Engineer  ', ['title', 'lower']],
    ['engineer', ['engineer']],
    ['Software', []],
    ['ware Eng', []],
  ])('%j matches the whole value only, ignoring case', async (designation, expected) => {
    expectMatches(
      await ctx.list({ designation }),
      expected.map((key) => rows[key]),
    );
  });
});

describe('designation filter treats special characters literally', () => {
  let rows;

  beforeEach(async () => {
    rows = {
      underscore: await ctx.seed({ designation: 'Dev_Ops' }),
      percent: await ctx.seed({ designation: '100% Remote' }),
      backslash: await ctx.seed({ designation: 'R\\D' }),
    };
    await ctx.seed({ designation: 'DevXOps' });
    await ctx.seed({ designation: '100 Remote' });
    await ctx.seed({ designation: 'RD' });
  });

  it.each([
    ['dev_ops', ['underscore']],
    ['100% remote', ['percent']],
    ['r\\d', ['backslash']],
    ['%', []],
    ['_', []],
    ['\\', []],
    ['100%', []],
  ])('%j', async (designation, expected) => {
    expectMatches(
      await ctx.list({ designation }),
      expected.map((key) => rows[key]),
    );
  });
});

describe('designation length (FR10)', () => {
  const longest = 'd'.repeat(100);

  it('accepts 100 characters, counted after trimming', async () => {
    const target = await ctx.seed({ designation: longest });
    await ctx.seed();

    expectMatches(await ctx.list({ designation: longest }), [target]);
    expectMatches(await ctx.list({ designation: `  ${longest}  ` }), [target]);
  });

  it('returns 400 for 101 characters', async () => {
    const res = await ctx.list({ designation: 'd'.repeat(101) });

    expectError(res, 400, 'VALIDATION_ERROR');
  });
});

describe('joining-date range (FR5)', () => {
  const DATES = ['2024-04-01', '2024-02-28', '2024-03-31', '2024-02-29', '2024-03-01'];
  let byDate;

  beforeEach(async () => {
    byDate = {};
    for (const date of DATES) {
      byDate[date] = await ctx.seed({
        joiningDate: new Date(date),
        // Far outside every range, so that filtering on createdAt cannot pass.
        createdAt: new Date('2019-06-15'),
      });
    }
  });

  it.each([
    [
      'dateFrom alone, inclusive',
      { dateFrom: '2024-02-29' },
      ['2024-02-29', '2024-03-01', '2024-03-31', '2024-04-01'],
    ],
    [
      'dateTo alone, inclusive',
      { dateTo: '2024-03-01' },
      ['2024-02-28', '2024-02-29', '2024-03-01'],
    ],
    [
      'both boundaries, inclusive',
      { dateFrom: '2024-03-01', dateTo: '2024-03-31' },
      ['2024-03-01', '2024-03-31'],
    ],
    ['equal boundaries', { dateFrom: '2024-02-29', dateTo: '2024-02-29' }, ['2024-02-29']],
    ['a range after every date', { dateFrom: '2024-05-01' }, []],
    ['a range before every date', { dateTo: '2024-01-01' }, []],
  ])('applies %s', async (_label, query, expected) => {
    expectMatches(
      await ctx.list(query),
      expected.map((date) => byDate[date]),
    );
  });

  it('returns 400 when dateFrom is later than dateTo', async () => {
    const res = await ctx.list({ dateFrom: '2024-03-02', dateTo: '2024-03-01' });

    expectError(res, 400, 'VALIDATION_ERROR');
  });
});

describe('combined filters (FR8, AC3)', () => {
  let query;
  let matching;
  let base;

  beforeEach(async () => {
    const other = await createDepartment({ name: 'Other' });
    query = {
      search: 'nova',
      departmentId: ctx.department.id,
      isActive: 'true',
      designation: 'analyst',
      dateFrom: '2024-01-01',
      dateTo: '2024-12-31',
    };
    base = { designation: 'Analyst', joiningDate: new Date('2024-06-01') };

    // One match through each searchable field: OR inside the AND.
    matching = [
      await ctx.seed({ ...base, firstName: 'Nova' }),
      await ctx.seed({ ...base, lastName: 'Novak' }),
      await ctx.seed({ ...base, email: 'nova.a@fixture.test' }),
      await ctx.seed({ ...base, employeeCode: 'NOVA-1' }),
    ];

    // Each of these fails exactly one condition.
    await ctx.seed({ ...base, firstName: 'Nova', departmentId: other.id });
    await ctx.seed({ ...base, lastName: 'Novak', status: 'INACTIVE' });
    await ctx.seed({ ...base, email: 'nova.b@fixture.test', designation: 'Manager' });
    await ctx.seed({ ...base, employeeCode: 'NOVA-2', joiningDate: new Date('2023-12-31') });
    await ctx.seed({ ...base, firstName: 'Nova', joiningDate: new Date('2025-01-01') });
    await ctx.seed({ ...base });
  });

  it('ANDs every filter with the search', async () => {
    expectMatches(await ctx.list(query), matching);
  });

  it('combines a full-name search with filters', async () => {
    const target = await ctx.seed({ ...base, firstName: 'Ada', lastName: 'Byron' });
    await ctx.seed({ ...base, firstName: 'Ada', lastName: 'Byron', status: 'INACTIVE' });

    expectMatches(await ctx.list({ ...query, search: 'da Byr' }), [target]);
  });

  it('returns nothing when the conditions exclude everyone', async () => {
    const empty = await createDepartment({ name: 'Empty' });

    expectMatches(await ctx.list({ ...query, departmentId: empty.id }), []);
  });
});
