import { describe, it, expect } from 'vitest';
import { loginSchema } from '../../src/validators/auth.validator.js';

/** Unit tests for loginSchema in src/validators/auth.validator.js (Feature 04). */
describe('loginSchema', () => {
  const valid = { email: 'user@example.com', password: 'Synthetic-Test-Pass-1!' };
  const DOMAIN = '@example.com';
  const emailOfLength = (length) => `${'a'.repeat(length - DOMAIN.length)}${DOMAIN}`;

  const parse = (overrides) => loginSchema.safeParse({ ...valid, ...overrides });

  describe('accepts and normalizes', () => {
    it('returns a valid input unchanged', () => {
      expect(loginSchema.parse(valid)).toEqual(valid);
    });

    it('trims and lowercases the email', () => {
      const result = loginSchema.parse({ ...valid, email: '  User.Name@Example.COM  ' });

      expect(result.email).toBe('user.name@example.com');
    });

    it('does not trim or re-case the password', () => {
      const password = '  MiXed Case Synthetic  ';

      expect(loginSchema.parse({ ...valid, password }).password).toBe(password);
    });

    it('accepts an email of 254 characters', () => {
      expect(parse({ email: emailOfLength(254) }).success).toBe(true);
    });

    it('accepts a password of 128 characters', () => {
      expect(parse({ password: 'a'.repeat(128) }).success).toBe(true);
    });

    it('accepts a single-character password (no strength policy at login)', () => {
      expect(parse({ password: 'a' }).success).toBe(true);
    });

    it('strips unknown fields', () => {
      const result = loginSchema.parse({ ...valid, role: 'ADMIN', status: 'ACTIVE' });

      expect(result).toEqual(valid);
    });
  });

  describe('rejects', () => {
    it.each([
      ['a missing value', undefined],
      ['an empty string', ''],
      ['only whitespace', '   '],
      ['no @', 'user.example.com'],
      ['no domain', 'user@'],
      ['no local part', '@example.com'],
      ['inner whitespace', 'us er@example.com'],
      ['255 characters', emailOfLength(255)],
      ['a number', 42],
      ['null', null],
      ['an array', ['user@example.com']],
    ])('an email that is %s', (_label, email) => {
      const result = parse({ email });

      expect(result.success).toBe(false);
      expect(result.error.issues.map((issue) => issue.path[0])).toContain('email');
    });

    it.each([
      ['a missing value', undefined],
      ['an empty string', ''],
      ['129 characters', 'a'.repeat(129)],
      ['a number', 12345],
      ['null', null],
      ['an object', { not: 'a string' }],
    ])('a password that is %s', (_label, password) => {
      const result = parse({ password });

      expect(result.success).toBe(false);
      expect(result.error.issues.map((issue) => issue.path[0])).toContain('password');
    });

    it.each([
      ['undefined', undefined],
      ['null', null],
      ['a string', 'user@example.com'],
      ['an array', []],
    ])('a body that is %s', (_label, body) => {
      expect(loginSchema.safeParse(body).success).toBe(false);
    });
  });
});
