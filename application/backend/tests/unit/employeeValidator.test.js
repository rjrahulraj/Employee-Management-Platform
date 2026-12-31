import { describe, it, expect } from 'vitest';
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  updateEmployeeStatusSchema,
  listEmployeesQuerySchema,
  employeeIdParamsSchema,
} from '../../src/validators/employee.validator.js';

/**
 * Unit tests for src/validators/employee.validator.js (Feature 07). Trimming and
 * letter-case normalization are expected in the schemas, as in the user and
 * department validators.
 */

const DEPARTMENT_ID = '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9c';

const VALID = {
  employeeCode: 'EMP001',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
  phone: '+911234567890',
  departmentId: DEPARTMENT_ID,
  designation: 'Software Engineer',
  dateOfJoining: '2026-01-15',
};

const REQUIRED = [
  'employeeCode',
  'firstName',
  'lastName',
  'email',
  'departmentId',
  'designation',
  'dateOfJoining',
];

const INVALID_TEXT = [
  ['empty', ''],
  ['only whitespace', '   '],
  ['101 characters', 'n'.repeat(101)],
  ['a number', 42],
  ['null', null],
  ['an array', ['text']],
  ['containing a NUL character', 'a\u0000b'],
  ['containing a lone high surrogate', 'a\uD800b'],
  ['containing a lone low surrogate', 'a\uDC00b'],
];

const INVALID_VALUES = [
  ['employeeCode', ''],
  ['employeeCode', '   '],
  ['employeeCode', 'C'.repeat(21)],
  ['employeeCode', 1001],
  ['employeeCode', null],
  ['employeeCode', 'EMP\u0000001'],
  ['employeeCode', 'EMP\uD800001'],
  // 11 characters as sent, 22 once upper-cased.
  ['employeeCode', 'ß'.repeat(11)],
  ...['firstName', 'lastName', 'designation'].flatMap((field) =>
    INVALID_TEXT.map(([, value]) => [field, value]),
  ),
  ['email', ''],
  ['email', 'john.example.com'],
  ['email', 'john@'],
  ['email', 'jo hn@example.com'],
  ['email', `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`],
  ['email', null],
  ['phone', ''],
  ['phone', '123456'],
  ['phone', '1234567890123456'],
  ['phone', '+'],
  ['phone', '++1234567'],
  ['phone', '+91 12345 67890'],
  ['phone', '+1-555-0101'],
  ['phone', 'abcdefgh'],
  ['phone', 1234567890],
  ['departmentId', 'department-id'],
  ['departmentId', ''],
  ['departmentId', null],
  ['dateOfJoining', '0000-01-01'],
  ['dateOfJoining', '2026-02-30'],
  ['dateOfJoining', '2025-02-29'],
  ['dateOfJoining', '2026-13-01'],
  ['dateOfJoining', '2026-01-00'],
  ['dateOfJoining', '2026-01-15T00:00:00Z'],
  ['dateOfJoining', '15-01-2026'],
  ['dateOfJoining', '2026-1-5'],
  ['dateOfJoining', ''],
  ['dateOfJoining', null],
];

const PROTECTED_FIELDS = [
  'id',
  'isActive',
  'status',
  'joiningDate',
  'department',
  'createdAt',
  'updatedAt',
  'unexpected',
];

/** Asserts the parse failed and that the named field was reported. */
function expectFieldError(result, field) {
  expect(result.success).toBe(false);
  expect(result.error.issues.map((issue) => issue.path[0])).toContain(field);
}

describe('createEmployeeSchema', () => {
  const parse = (overrides) => createEmployeeSchema.safeParse({ ...VALID, ...overrides });

  it('accepts a complete body', () => {
    expect(parse({}).success).toBe(true);
  });

  it.each(REQUIRED)('requires %s', (field) => {
    const { [field]: _omitted, ...body } = VALID;

    expectFieldError(createEmployeeSchema.safeParse(body), field);
  });

  it('trims text, upper-cases the code and lower-cases the email', () => {
    const result = createEmployeeSchema.parse({
      ...VALID,
      employeeCode: '  emp001  ',
      firstName: '  Mary  Jane  ',
      lastName: '  Doe  ',
      email: '  John@Example.COM  ',
      designation: '  Engineer  ',
    });

    expect(result).toMatchObject({
      employeeCode: 'EMP001',
      firstName: 'Mary  Jane',
      lastName: 'Doe',
      email: 'john@example.com',
      designation: 'Engineer',
    });
  });

  it('accepts a body without a phone and one with a null phone', () => {
    const { phone: _omitted, ...body } = VALID;

    expect(createEmployeeSchema.safeParse(body).success).toBe(true);
    expect(parse({ phone: null }).success).toBe(true);
  });

  it.each([
    ['employeeCode', 'C'.repeat(20)],
    ['firstName', 'f'.repeat(100)],
    ['lastName', 'l'.repeat(100)],
    ['designation', 'd'.repeat(100)],
    ['email', `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`],
    ['phone', '1234567'],
    ['phone', '+123456789012345'],
    ['firstName', 'Rocket \u{1F680}'],
    ['dateOfJoining', '2024-02-29'],
    ['dateOfJoining', '2999-01-01'],
  ])('accepts %s = %j', (field, value) => {
    expect(parse({ [field]: value }).success).toBe(true);
  });

  it.each(INVALID_VALUES)('rejects %s = %j', (field, value) => {
    expectFieldError(parse({ [field]: value }), field);
  });

  it.each(PROTECTED_FIELDS)(
    'rejects the unsupported field %s rather than stripping it',
    (field) => {
      expect(parse({ [field]: 'value' }).success).toBe(false);
    },
  );
});

describe('updateEmployeeSchema', () => {
  it.each([
    'firstName',
    'lastName',
    'email',
    'phone',
    'designation',
    'departmentId',
    'dateOfJoining',
  ])('accepts %s alone', (field) => {
    const result = updateEmployeeSchema.safeParse({ [field]: VALID[field] });

    expect(result.success).toBe(true);
    expect(Object.keys(result.data)).toEqual([field]);
  });

  it('keeps a null phone as a request to clear it', () => {
    expect(updateEmployeeSchema.parse({ phone: null })).toEqual({ phone: null });
  });

  it('normalizes values as on create', () => {
    expect(
      updateEmployeeSchema.parse({ firstName: '  Jo  ', email: '  Jo@Example.COM  ' }),
    ).toEqual({ firstName: 'Jo', email: 'jo@example.com' });
  });

  it('rejects an empty body', () => {
    expect(updateEmployeeSchema.safeParse({}).success).toBe(false);
  });

  it.each(INVALID_VALUES.filter(([field]) => field !== 'employeeCode'))(
    'rejects %s = %j',
    (field, value) => {
      expectFieldError(updateEmployeeSchema.safeParse({ [field]: value }), field);
    },
  );

  it.each(['employeeCode', ...PROTECTED_FIELDS])(
    'rejects the unsupported field %s rather than stripping it',
    (field) => {
      expect(updateEmployeeSchema.safeParse({ firstName: 'Jo', [field]: 'value' }).success).toBe(
        false,
      );
    },
  );
});

describe('updateEmployeeStatusSchema', () => {
  it.each([true, false])('accepts isActive %s', (isActive) => {
    expect(updateEmployeeStatusSchema.parse({ isActive })).toEqual({ isActive });
  });

  it.each([
    ['is missing', {}],
    ['is a string', { isActive: 'false' }],
    ['is a number', { isActive: 0 }],
    ['is null', { isActive: null }],
    ['comes with another field', { isActive: true, firstName: 'Sneaky' }],
  ])('rejects a body where isActive %s', (_label, body) => {
    expect(updateEmployeeStatusSchema.safeParse(body).success).toBe(false);
  });
});

describe('listEmployeesQuerySchema', () => {
  it('accepts an empty query', () => {
    const result = listEmployeesQuerySchema.parse({});

    // The integration tests prove the defaults; the schema need not apply them.
    expect(Number(result.page ?? 1)).toBe(1);
    expect(Number(result.limit ?? 10)).toBe(10);
  });

  it('accepts page and the maximum limit from the query string', () => {
    const result = listEmployeesQuerySchema.parse({ page: '2', limit: '100' });

    expect(Number(result.page)).toBe(2);
    expect(Number(result.limit)).toBe(100);
  });

  it.each([
    ['page', '0'],
    ['page', '-1'],
    ['page', '1.5'],
    ['page', 'abc'],
    ['page', ['1', '2']],
    ['limit', '0'],
    ['limit', '-5'],
    ['limit', '2.5'],
    ['limit', 'ten'],
    ['limit', '101'],
  ])('rejects %s = %j', (field, value) => {
    expectFieldError(listEmployeesQuerySchema.safeParse({ [field]: value }), field);
  });
});

describe('listEmployeesQuerySchema: search, filters and sorting (Feature 08)', () => {
  const parse = (query) => listEmployeesQuerySchema.safeParse(query);

  it.each([
    ['search', 'john'],
    ['search', ''],
    ['search', '   '],
    ['search', '%_\\'],
    ['search', 's'.repeat(254)],
    ['search', `  ${'s'.repeat(254)}  `],
    ['departmentId', DEPARTMENT_ID],
    ['departmentId', DEPARTMENT_ID.toUpperCase()],
    ['isActive', 'true'],
    ['isActive', 'false'],
    ['designation', 'd'.repeat(100)],
    ['designation', `  ${'d'.repeat(100)}  `],
    ['dateFrom', '2024-02-29'],
    ['dateTo', '2024-02-29'],
    ['sortBy', 'firstName'],
    ['sortBy', 'lastName'],
    ['sortBy', 'employeeCode'],
    ['sortBy', 'dateOfJoining'],
    ['sortBy', 'createdAt'],
    ['sortOrder', 'asc'],
    ['sortOrder', 'desc'],
  ])('accepts %s = %j', (field, value) => {
    expect(parse({ [field]: value }).success).toBe(true);
  });

  it('trims search and designation', () => {
    const result = listEmployeesQuerySchema.parse({
      search: '  john  ',
      designation: '  Engineer  ',
    });

    expect(result.search).toBe('john');
    // Matching ignores case, so the schema may or may not change it.
    expect(result.designation.toLowerCase()).toBe('engineer');
  });

  it('lower-cases departmentId', () => {
    const result = listEmployeesQuerySchema.parse({ departmentId: DEPARTMENT_ID.toUpperCase() });

    expect(result.departmentId).toBe(DEPARTMENT_ID);
  });

  it.each(['', '   '])('treats search = %j as absent', (search) => {
    const result = listEmployeesQuerySchema.parse({ search });

    expect(result.search || undefined).toBeUndefined();
  });

  it.each([
    ['search', 's'.repeat(255)],
    ['search', 'a\u0000b'],
    ['search', 'a\uD800b'],
    ['search', ['a', 'b']],
    ['departmentId', ''],
    ['departmentId', 'department-id'],
    ['departmentId', [DEPARTMENT_ID, DEPARTMENT_ID]],
    ['isActive', ''],
    ['isActive', 'TRUE'],
    ['isActive', '1'],
    ['isActive', 'yes'],
    ['isActive', ['true', 'false']],
    ['designation', ''],
    ['designation', '   '],
    ['designation', 'd'.repeat(101)],
    ['designation', 'a\u0000b'],
    ['designation', 'a\uD800b'],
    ['designation', ['a', 'b']],
    ...['dateFrom', 'dateTo'].flatMap((field) =>
      [
        '',
        '2026-02-30',
        '2025-02-29',
        '2026-13-01',
        '0000-01-01',
        '2026-1-5',
        '15-01-2026',
        '2026-01-15T00:00:00Z',
        ['2024-01-01', '2024-02-01'],
      ].map((value) => [field, value]),
    ),
    ['sortBy', ''],
    ['sortBy', 'email'],
    ['sortBy', 'joiningDate'],
    ['sortBy', 'passwordHash'],
    ['sortBy', ['firstName', 'lastName']],
    ['sortOrder', ''],
    ['sortOrder', 'up'],
    ['sortOrder', ['asc', 'desc']],
    ['page', ''],
    ['limit', ''],
  ])('rejects %s = %j', (field, value) => {
    expectFieldError(parse({ [field]: value }), field);
  });

  it('rejects dateFrom later than dateTo', () => {
    expect(parse({ dateFrom: '2024-03-02', dateTo: '2024-03-01' }).success).toBe(false);
  });

  it('accepts equal dateFrom and dateTo', () => {
    expect(parse({ dateFrom: '2024-03-01', dateTo: '2024-03-01' }).success).toBe(true);
  });

  it('strips unknown parameters instead of passing them on', () => {
    const result = listEmployeesQuerySchema.parse({
      passwordHash: 'x',
      status: 'INACTIVE',
      orderBy: 'email',
      'where[status]': 'INACTIVE',
    });

    for (const key of ['passwordHash', 'status', 'orderBy', 'where[status]']) {
      expect(result).not.toHaveProperty([key]);
    }
  });
});

describe('employeeIdParamsSchema', () => {
  it('accepts a UUID', () => {
    expect(employeeIdParamsSchema.parse({ id: DEPARTMENT_ID })).toEqual({ id: DEPARTMENT_ID });
  });

  it.each([undefined, '', 'abc', '123', '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9'])(
    'rejects the id %j',
    (id) => {
      expectFieldError(employeeIdParamsSchema.safeParse({ id }), 'id');
    },
  );
});
