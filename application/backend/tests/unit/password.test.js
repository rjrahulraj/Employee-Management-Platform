import { describe, it, expect, beforeAll } from 'vitest';
import bcrypt from 'bcryptjs';
import { verifyPassword } from '../../src/utils/password.js';

/** Unit tests for src/utils/password.js (Feature 04: FR1, AC1, AC2). */
describe('verifyPassword', () => {
  const PASSWORD = 'Synthetic-Test-Pass-1!';
  let hash;

  beforeAll(async () => {
    // Minimal cost keeps the unit test fast; verification reads the cost from the hash.
    hash = await bcrypt.hash(PASSWORD, 4);
  });

  it('resolves true for the matching password', async () => {
    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
  });

  it.each([
    ['a different password', 'Wrong-Synthetic-Pass-9!'],
    ['a different letter case', PASSWORD.toLowerCase()],
    ['surrounding whitespace', ` ${PASSWORD} `],
    ['an empty string', ''],
  ])('resolves false for %s', async (_label, candidate) => {
    await expect(verifyPassword(candidate, hash)).resolves.toBe(false);
  });

  it('does not treat the stored hash itself as the password', async () => {
    await expect(verifyPassword(hash, hash)).resolves.toBe(false);
  });
});
