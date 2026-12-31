import { describe, it, expect, beforeEach } from 'vitest';
import { expectError } from '../helpers/authApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import { toApiEmployee } from '../helpers/employeesApi.js';
import { setupEmployeeSearch, expectPage, expectMatches } from '../helpers/employeeSearchApi.js';

/** GET /api/v1/employees?search=: FR1, FR10, AC1, AC8. */

let ctx;

beforeEach(async () => {
  ctx = await setupEmployeeSearch();
});

describe('search by each supported field (AC1)', () => {
  let target;

  beforeEach(async () => {
    target = await ctx.seed({
      firstName: 'Marigold',
      lastName: 'Thistlewood',
      // Deliberately unrelated to the name, so that each case proves one field.
      email: 'kingfisher@fixture.test',
      employeeCode: 'HAWK-77',
    });
    await ctx.seed();
    await ctx.seed();
  });

  it.each([
    ['first name', 'Marigold'],
    ['part of the first name', 'arigo'],
    ['first name in another case', 'mARIGOLD'],
    ['last name', 'Thistlewood'],
    ['part of the last name', 'stlew'],
    ['last name in another case', 'THISTLEWOOD'],
    ['full name', 'Marigold Thistlewood'],
    ['full name across the boundary', 'old Thi'],
    ['full name in another case', 'marigold THISTLEWOOD'],
    ['email', 'kingfisher@fixture.test'],
    ['part of the email', 'ngfish'],
    ['email in another case', 'KingFisher@Fixture.TEST'],
    ['employee code', 'HAWK-77'],
    ['part of the employee code', 'WK-7'],
    ['employee code in another case', 'hawk-77'],
    ['a term with surrounding whitespace', '  Marigold  '],
  ])('finds an employee by %s', async (_label, search) => {
    expectMatches(await ctx.list({ search }), [target]);
  });
});

describe('search results', () => {
  it('ORs the fields together', async () => {
    const byFirstName = await ctx.seed({ firstName: 'Orion' });
    const byLastName = await ctx.seed({ lastName: 'Orionson' });
    const byEmail = await ctx.seed({ email: 'team.orion@fixture.test' });
    const byCode = await ctx.seed({ employeeCode: 'ORION-1' });
    await ctx.seed();

    expectMatches(await ctx.list({ search: 'orion' }), [byFirstName, byLastName, byEmail, byCode]);
  });

  it('returns every partial match', async () => {
    const ann = await ctx.seed({ firstName: 'Ann' });
    const joanna = await ctx.seed({ firstName: 'Joanna' });
    const hann = await ctx.seed({ lastName: 'Hannigan' });
    await ctx.seed({ firstName: 'Nina' });

    expectMatches(await ctx.list({ search: 'ann' }), [ann, joanna, hann]);
  });

  it('returns the approved fields of inactive employees and departments too', async () => {
    const closed = await createDepartment({ name: 'Closed', isActive: false });
    const former = await ctx.seed({
      firstName: 'Marigold',
      departmentId: closed.id,
      status: 'INACTIVE',
      phone: '+911234567890',
    });
    await ctx.seed();

    const res = await ctx.list({ search: 'marigold' });

    expectMatches(res, [former]);
    expect(res.body.data).toEqual([toApiEmployee(former, closed)]);
  });

  it('returns an empty list with total 0 when nothing matches', async () => {
    await ctx.seed();

    const res = await ctx.list({ search: 'nothing-like-this' });

    expectPage(res, { page: 1, limit: 10, total: 0, totalPages: 0 });
    expect(res.body.data).toEqual([]);
  });

  it('does not search phone, designation, department name or id', async () => {
    const lab = await createDepartment({ name: 'Observatory' });
    const employee = await ctx.seed({
      departmentId: lab.id,
      phone: '+919876543210',
      designation: 'Astronaut',
    });

    for (const search of ['9876543210', 'Astronaut', 'Observatory', employee.id]) {
      expectMatches(await ctx.list({ search }), []);
    }
  });
});

describe('full name (firstName, one space, lastName)', () => {
  it('matches a term spanning both names and nothing that only shares words', async () => {
    const john = await ctx.seed({ firstName: 'John', lastName: 'Doe' });
    await ctx.seed({ firstName: 'John', lastName: 'Smith' });
    await ctx.seed({ firstName: 'Jane', lastName: 'Doe' });
    await ctx.seed({ firstName: 'Doe', lastName: 'John' });

    expectMatches(await ctx.list({ search: 'hn Do' }), [john]);
    expectMatches(await ctx.list({ search: 'john doe' }), [john]);
    expectMatches(await ctx.list({ search: 'hnDo' }), []);
  });

  it.each([
    ['Mary Jane', 'mary'],
    ['Jane Wat', 'mary'],
    ['ry Jane Wats', 'mary'],
    ['mary jane watson', 'mary'],
    ['Ana Maria', 'ana'],
    ['de la Cruz', 'ana'],
    ['Maria de la', 'ana'],
    ['ria de l', 'ana'],
    ['Ana Maria de la Cruz', 'ana'],
  ])('handles names containing spaces: "%s"', async (search, expected) => {
    const rows = {
      mary: await ctx.seed({ firstName: 'Mary Jane', lastName: 'Watson' }),
      ana: await ctx.seed({ firstName: 'Ana Maria', lastName: 'de la Cruz' }),
    };
    await ctx.seed({ firstName: 'Mary', lastName: 'Smith' });
    await ctx.seed({ firstName: 'Ana', lastName: 'Lopez' });

    expectMatches(await ctx.list({ search }), [rows[expected]]);
  });

  it('matches a full name longer than either column', async () => {
    const long = await ctx.seed({ firstName: 'a'.repeat(100), lastName: 'b'.repeat(100) });
    await ctx.seed({ firstName: 'a'.repeat(100), lastName: 'c'.repeat(100) });

    expectMatches(await ctx.list({ search: `${'a'.repeat(100)} ${'b'.repeat(100)}` }), [long]);
  });
});

describe('empty search (AC10)', () => {
  it.each(['', '   '])('ignores search=%j', async (search) => {
    const active = await ctx.seed();
    const inactive = await ctx.seed({ status: 'INACTIVE' });

    expectMatches(await ctx.list({ search }), [active, inactive]);
    // The other parameters still apply.
    expectMatches(await ctx.list({ search, isActive: 'false' }), [inactive]);
  });
});

describe('special characters are literal text', () => {
  let rows;

  beforeEach(async () => {
    rows = {
      percent: await ctx.seed({ firstName: '50%', lastName: 'Off' }),
      underscore: await ctx.seed({ firstName: 'snake_case' }),
      backslash: await ctx.seed({ lastName: 'back\\slash' }),
      apostrophe: await ctx.seed({ lastName: "O'Brien" }),
      accented: await ctx.seed({ firstName: 'Zoë' }),
    };
    // Each of these would match if a wildcard or escape character were interpreted.
    await ctx.seed({ firstName: '500', lastName: 'Off' });
    await ctx.seed({ firstName: 'snakeXcase' });
    await ctx.seed({ lastName: 'backslash' });
  });

  it.each([
    ['%', 'percent'],
    ['50%', 'percent'],
    ['0% Of', 'percent'],
    ['_', 'underscore'],
    ['e_c', 'underscore'],
    ['\\', 'backslash'],
    ['k\\s', 'backslash'],
    ["O'Brien", 'apostrophe'],
    ['Zoë', 'accented'],
  ])('search %j matches only the employee containing it', async (search, expected) => {
    expectMatches(await ctx.list({ search }), [rows[expected]]);
  });

  it.each(['%%', 's%e', 'sn_ke', '\\%', '.*', '[a-z]', '(', "' OR '1'='1", '"; --'])(
    'search %j matches nobody and causes no error',
    async (search) => {
      expectMatches(await ctx.list({ search }), []);
    },
  );
});

describe('wildcard characters in email and employee code', () => {
  it('matches an underscore literally in both', async () => {
    const email = await ctx.seed({ email: 'first_last@fixture.test' });
    const code = await ctx.seed({ employeeCode: 'AB_1' });
    await ctx.seed({ email: 'firstxlast@fixture.test' });
    await ctx.seed({ employeeCode: 'ABX1' });

    expectMatches(await ctx.list({ search: 'first_last' }), [email]);
    expectMatches(await ctx.list({ search: 'ab_1' }), [code]);
  });
});

describe('wildcard characters after the space of a full name', () => {
  it.each([
    ['_', 'om _', '_x', 'ax'],
    ['%', 'om %', '%x', 'ax'],
    // Unescaped, "\x" would mean a plain "x".
    ['\\', 'om \\x', '\\xy', 'xy'],
  ])('matches %j literally', async (_character, search, lastName, decoy) => {
    const target = await ctx.seed({ firstName: 'Tom', lastName });
    await ctx.seed({ firstName: 'Tom', lastName: decoy });

    expectMatches(await ctx.list({ search }), [target]);
  });
});

describe('search length and encoding (FR10, AC8)', () => {
  const longest = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;

  it('accepts 254 characters, counted after trimming', async () => {
    expect(longest).toHaveLength(254);
    const target = await ctx.seed({ email: longest });
    await ctx.seed();

    expectMatches(await ctx.list({ search: longest }), [target]);
    expectMatches(await ctx.list({ search: `  ${longest}  ` }), [target]);
  });

  it.each([
    ['255 characters', 's'.repeat(255)],
    ['a NUL character', 'a\u0000b'],
  ])('returns 400 for a search with %s', async (_label, search) => {
    await ctx.seed();

    expectError(await ctx.list({ search }), 400, 'VALIDATION_ERROR');
  });
});
