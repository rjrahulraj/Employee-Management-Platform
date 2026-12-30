import { describe, it, expect } from 'vitest';
import {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
  userIdParamsSchema,
} from '../../src/validators/user.validator.js';

/** Unit tests for src/validators/user.validator.js (Feature 05). */
const VALID = {
  name: 'Sample Person',
  email: 'sample@example.com',
  password: 'Synthetic-Create-Pass-1!',
  role: 'HR',
};

const DOMAIN = '@example.com';
const emailOfLength = (length) => `${'a'.repeat(length - DOMAIN.length)}${DOMAIN}`;

/** Asserts the parse failed and that the named field was reported. */
function expectFieldError(result, field) {
  expect(result.success).toBe(false);
  expect(result.error.issues.map((issue) => issue.path[0])).toContain(field);
}

describe('createUserSchema', () => {
  const parse = (overrides) => createUserSchema.safeParse({ ...VALID, ...overrides });

  it.each(['ADMIN', 'HR'])('accepts valid input with role %s', (role) => {
    expect(createUserSchema.parse({ ...VALID, role })).toEqual({ ...VALID, role });
  });

  it('trims the name and trims and lowercases the email', () => {
    const result = createUserSchema.parse({
      ...VALID,
      name: '  Sample Person  ',
      email: '  Sample@Example.COM  ',
    });

    expect(result).toEqual(VALID);
  });

  it.each(['name', 'email', 'password', 'role'])('requires %s', (field) => {
    expectFieldError(parse({ [field]: undefined }), field);
  });

  it.each([
    ['1 character', 'A'],
    ['100 characters', 'n'.repeat(100)],
  ])('accepts a name of %s', (_label, name) => {
    expect(parse({ name }).success).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['only whitespace', '   '],
    ['101 characters', 'n'.repeat(101)],
    ['a number', 42],
    ['null', null],
  ])('rejects a name that is %s', (_label, name) => {
    expectFieldError(parse({ name }), 'name');
  });

  it.each([
    ['without @', 'sample.example.com'],
    ['without a domain', 'sample@'],
    ['with inner whitespace', 'sam ple@example.com'],
    ['of 255 characters', emailOfLength(255)],
    ['that is a number', 42],
  ])('rejects an email %s', (_label, email) => {
    expectFieldError(parse({ email }), 'email');
  });

  it.each([
    ['exactly 12 characters', 'Abcdefgh1!xy'],
    ['exactly 72 ASCII bytes', `Aa1!${'a'.repeat(68)}`],
    ['exactly 72 bytes with two-byte characters', `Aa1!${'é'.repeat(34)}`],
  ])('accepts a password of %s', (_label, password) => {
    expect(parse({ password }).success).toBe(true);
  });

  it.each([
    ['of 11 characters', 'Abcdefgh1!x'],
    ['of 73 ASCII bytes', `Aa1!${'a'.repeat(69)}`],
    ['of 73 bytes in 39 characters', `Aa1!x${'é'.repeat(34)}`],
    ['without an uppercase letter', 'abcdefgh1!xyz'],
    ['without a lowercase letter', 'ABCDEFGH1!XYZ'],
    ['without a digit', 'Abcdefghij!xy'],
    ['without a symbol', 'Abcdefgh12xyz'],
    ['that is empty', ''],
    ['that is a number', 123456789012],
  ])('rejects a password %s', (_label, password) => {
    expectFieldError(parse({ password }), 'password');
  });

  it.each(['MANAGER', 'admin', '', null])('rejects the role %j', (role) => {
    expectFieldError(parse({ role }), 'role');
  });

  it.each(['passwordHash', 'id', 'status', 'isActive', 'createdAt', 'updatedAt', 'unexpected'])(
    'rejects the unsupported field %s rather than stripping it',
    (field) => {
      expect(parse({ [field]: 'value' }).success).toBe(false);
    },
  );
});

describe('updateUserSchema', () => {
  it.each([
    ['name', { name: 'New Name' }],
    ['email', { email: 'new@example.com' }],
    ['role', { role: 'ADMIN' }],
    ['all three', { name: 'New Name', email: 'new@example.com', role: 'HR' }],
  ])('accepts %s without adding other fields', (_label, body) => {
    expect(updateUserSchema.parse(body)).toEqual(body);
  });

  it('trims the name and trims and lowercases the email', () => {
    const result = updateUserSchema.parse({ name: '  New Name  ', email: ' New@Example.COM ' });

    expect(result).toEqual({ name: 'New Name', email: 'new@example.com' });
  });

  it.each([
    ['name', ''],
    ['name', '   '],
    ['name', 'n'.repeat(101)],
    ['name', null],
    ['email', 'not-an-email'],
    ['email', 42],
    ['role', 'MANAGER'],
  ])('rejects an invalid %s (%j)', (field, value) => {
    expectFieldError(updateUserSchema.safeParse({ [field]: value }), field);
  });

  it.each([
    'passwordHash',
    'password',
    'id',
    'status',
    'isActive',
    'createdAt',
    'updatedAt',
    'unexpected',
  ])('rejects the unsupported field %s rather than stripping it', (field) => {
    expect(updateUserSchema.safeParse({ name: 'New Name', [field]: 'value' }).success).toBe(false);
  });
});

describe('updateUserStatusSchema', () => {
  it.each([true, false])('accepts isActive %s', (isActive) => {
    expect(updateUserStatusSchema.parse({ isActive })).toEqual({ isActive });
  });

  it.each([
    ['is missing', {}],
    ['is a string', { isActive: 'true' }],
    ['is a number', { isActive: 1 }],
    ['is null', { isActive: null }],
    ['comes with another field', { isActive: true, role: 'ADMIN' }],
  ])('rejects a body where isActive %s', (_label, body) => {
    expect(updateUserStatusSchema.safeParse(body).success).toBe(false);
  });
});

describe('listUsersQuerySchema', () => {
  it('accepts an empty query, with defaults of page 1 and limit 10 if applied here', () => {
    const result = listUsersQuerySchema.parse({});

    // The integration tests prove the defaults; the schema need not apply them.
    expect(Number(result.page ?? 1)).toBe(1);
    expect(Number(result.limit ?? 10)).toBe(10);
  });

  it('accepts page, limit and search from the query string', () => {
    const result = listUsersQuerySchema.parse({ page: '2', limit: '100', search: 'sample' });

    expect(Number(result.page)).toBe(2);
    expect(Number(result.limit)).toBe(100);
    expect(result.search).toBe('sample');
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
  ])('rejects %s = %j', (field, value) => {
    expectFieldError(listUsersQuerySchema.safeParse({ [field]: value }), field);
  });
});

describe('userIdParamsSchema', () => {
  it('accepts a UUID', () => {
    const params = { id: '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9c' };

    expect(userIdParamsSchema.parse(params)).toEqual(params);
  });

  it.each([undefined, '', 'abc', '123', '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6e7a8b9'])(
    'rejects the id %j',
    (id) => {
      expectFieldError(userIdParamsSchema.safeParse({ id }), 'id');
    },
  );
});
