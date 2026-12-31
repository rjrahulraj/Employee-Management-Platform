import { describe, it, expect } from 'vitest';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  updateDepartmentStatusSchema,
  listDepartmentsQuerySchema,
  departmentIdParamsSchema,
} from '../../src/validators/department.validator.js';

/**
 * Unit tests for src/validators/department.validator.js (Feature 06). Export
 * names follow the Feature 05 validator convention.
 */

/** Asserts the parse failed and that the named field was reported. */
function expectFieldError(result, field) {
  expect(result.success).toBe(false);
  expect(result.error.issues.map((issue) => issue.path[0])).toContain(field);
}

const INVALID_NAMES = [
  ['empty', ''],
  ['only whitespace', '   '],
  ['101 characters', 'n'.repeat(101)],
  ['a number', 42],
  ['null', null],
  ['an array', ['Engineering']],
  ['containing a NUL character', 'Engi\u0000neering'],
  ['containing a lone high surrogate', 'Engi\uD800neering'],
  ['containing a lone low surrogate', 'Engi\uDC00neering'],
  ['containing a reversed surrogate pair', 'Engi\uDE80\uD83Dneering'],
];

const INVALID_DESCRIPTIONS = [
  ['501 characters', 'd'.repeat(501)],
  ['a number', 42],
  ['a boolean', false],
  ['an array', ['text']],
  ['an object', { text: 'x' }],
  ['containing a NUL character', 'bad\u0000text'],
  ['containing a lone high surrogate', 'a\uD800'],
  ['containing a lone low surrogate', '\uDC00a'],
];

const PROTECTED_FIELDS = ['id', 'isActive', 'createdAt', 'updatedAt', 'employees', 'unexpected'];

describe('createDepartmentSchema', () => {
  const parse = (overrides) => createDepartmentSchema.safeParse({ name: 'Sample', ...overrides });

  it('accepts a name alone and a name with a description', () => {
    expect(createDepartmentSchema.parse({ name: 'Engineering' }).name).toBe('Engineering');
    expect(createDepartmentSchema.parse({ name: 'Engineering', description: 'Builds' })).toEqual({
      name: 'Engineering',
      description: 'Builds',
    });
  });

  it('trims both fields, preserving casing and internal spaces', () => {
    const result = createDepartmentSchema.parse({
      name: '  Research   and DEVELOPMENT  ',
      description: '  Two  spaces kept  ',
    });

    expect(result).toEqual({
      name: 'Research   and DEVELOPMENT',
      description: 'Two  spaces kept',
    });
  });

  it('requires name', () => {
    expectFieldError(createDepartmentSchema.safeParse({ description: 'No name' }), 'name');
  });

  it.each([
    ['1 character', 'A'],
    ['100 characters', 'n'.repeat(100)],
    ['100 characters inside surrounding whitespace', `  ${'n'.repeat(100)}  `],
  ])('accepts a name of %s', (_label, name) => {
    expect(parse({ name }).success).toBe(true);
  });

  it.each(INVALID_NAMES)('rejects a name that is %s', (_label, name) => {
    expectFieldError(parse({ name }), 'name');
  });

  it.each([
    ['500 characters', 'd'.repeat(500)],
    ['500 characters inside surrounding whitespace', `  ${'d'.repeat(500)}  `],
  ])('accepts a description of %s', (_label, description) => {
    expect(parse({ description }).success).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['only whitespace', '   '],
    ['null', null],
  ])('accepts a description that is %s as "no description"', (_label, description) => {
    const result = parse({ description });

    expect(result.success).toBe(true);
    // Whether the schema or the service turns "" into null is not specified.
    expect(result.data.description || null).toBeNull();
  });

  it.each(INVALID_DESCRIPTIONS)('rejects a description that is %s', (_label, description) => {
    expectFieldError(parse({ description }), 'description');
  });

  it.each(PROTECTED_FIELDS)(
    'rejects the unsupported field %s rather than stripping it',
    (field) => {
      expect(parse({ [field]: 'value' }).success).toBe(false);
    },
  );
});

describe('updateDepartmentSchema', () => {
  it.each([
    ['name', { name: 'New Name' }],
    ['description', { description: 'New text' }],
    ['both', { name: 'New Name', description: 'New text' }],
  ])('accepts %s without adding other fields', (_label, body) => {
    expect(updateDepartmentSchema.parse(body)).toEqual(body);
  });

  it('trims both fields', () => {
    expect(updateDepartmentSchema.parse({ name: '  New Name  ', description: '  Text  ' })).toEqual(
      { name: 'New Name', description: 'Text' },
    );
  });

  it.each([
    ['empty', ''],
    ['only whitespace', '   '],
    ['null', null],
  ])('accepts a description that is %s as a request to clear it', (_label, description) => {
    const result = updateDepartmentSchema.safeParse({ description });

    expect(result.success).toBe(true);
    // The key must survive, otherwise the request to clear would be lost.
    expect(result.data).toHaveProperty('description');
    expect(result.data.description || null).toBeNull();
  });

  it('rejects an empty body', () => {
    expect(updateDepartmentSchema.safeParse({}).success).toBe(false);
  });

  it.each(INVALID_NAMES)('rejects a name that is %s', (_label, name) => {
    expectFieldError(updateDepartmentSchema.safeParse({ name }), 'name');
  });

  it.each(INVALID_DESCRIPTIONS)('rejects a description that is %s', (_label, description) => {
    expectFieldError(updateDepartmentSchema.safeParse({ description }), 'description');
  });

  it.each(PROTECTED_FIELDS)(
    'rejects the unsupported field %s rather than stripping it',
    (field) => {
      expect(updateDepartmentSchema.safeParse({ name: 'New Name', [field]: 'value' }).success).toBe(
        false,
      );
    },
  );
});

describe('updateDepartmentStatusSchema', () => {
  it.each([true, false])('accepts isActive %s', (isActive) => {
    expect(updateDepartmentStatusSchema.parse({ isActive })).toEqual({ isActive });
  });

  it.each([
    ['is missing', {}],
    ['is a string', { isActive: 'false' }],
    ['is a number', { isActive: 0 }],
    ['is null', { isActive: null }],
    ['comes with another field', { isActive: true, name: 'Sneaky' }],
  ])('rejects a body where isActive %s', (_label, body) => {
    expect(updateDepartmentStatusSchema.safeParse(body).success).toBe(false);
  });
});

describe('listDepartmentsQuerySchema', () => {
  it('accepts an empty query and applies no status filter', () => {
    const result = listDepartmentsQuerySchema.parse({});

    // The integration tests prove the defaults; the schema need not apply them.
    expect(Number(result.page ?? 1)).toBe(1);
    expect(Number(result.limit ?? 10)).toBe(10);
    expect(result.isActive).toBeUndefined();
  });

  it('accepts page, limit and search from the query string', () => {
    const result = listDepartmentsQuerySchema.parse({ page: '2', limit: '100', search: 'sales' });

    expect(Number(result.page)).toBe(2);
    expect(Number(result.limit)).toBe(100);
    expect(result.search).toBe('sales');
  });

  it.each(['true', 'false'])('accepts isActive=%s', (isActive) => {
    const result = listDepartmentsQuerySchema.parse({ isActive });

    // May stay a string or become a boolean.
    expect(String(result.isActive)).toBe(isActive);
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
    ['search', ['a', 'b']],
    ['isActive', 'TRUE'],
    ['isActive', 'False'],
    ['isActive', '1'],
    ['isActive', '0'],
    ['isActive', 'yes'],
    ['isActive', ''],
    ['isActive', ['true', 'false']],
  ])('rejects %s = %j', (field, value) => {
    expectFieldError(listDepartmentsQuerySchema.safeParse({ [field]: value }), field);
  });
});

describe('surrogate handling', () => {
  // Valid pairs are ordinary characters; only unpaired halves are malformed.
  it('accepts surrogate pairs in name, description and search', () => {
    const body = { name: 'Rocket \u{1F680}', description: 'Launch \u{1F389} team' };

    expect(createDepartmentSchema.parse(body)).toEqual(body);
    expect(updateDepartmentSchema.parse(body)).toEqual(body);
    expect(listDepartmentsQuerySchema.parse({ search: '\u{1F680}' }).search).toBe('\u{1F680}');
  });

  it.each([
    ['high', 'a\uD800'],
    ['low', '\uDC00a'],
  ])('rejects a search containing a lone %s surrogate', (_label, search) => {
    expectFieldError(listDepartmentsQuerySchema.safeParse({ search }), 'search');
  });
});

describe('departmentIdParamsSchema', () => {
  it('accepts a UUID', () => {
    const params = { id: '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9c' };

    expect(departmentIdParamsSchema.parse(params)).toEqual(params);
  });

  it.each([undefined, '', 'abc', '123', '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9'])(
    'rejects the id %j',
    (id) => {
      expectFieldError(departmentIdParamsSchema.safeParse({ id }), 'id');
    },
  );
});
