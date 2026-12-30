import { describe, it, expect, vi, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';

/** Unit tests for hashPassword in src/utils/password.js (Feature 05: FR8, AC4). */
describe('hashPassword', () => {
  const PASSWORD = 'Synthetic-Hash-Pass-1!';

  /** Loads the module with a fresh config that uses the given cost factor. */
  async function loadWithRounds(rounds) {
    vi.stubEnv('BCRYPT_ROUNDS', String(rounds));
    vi.resetModules();
    return import('../../src/utils/password.js');
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([10, 11])('hashes with the configured BCRYPT_ROUNDS (%i)', async (rounds) => {
    const { hashPassword } = await loadWithRounds(rounds);

    const hash = await hashPassword(PASSWORD);

    expect(hash).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/);
    expect(bcrypt.getRounds(hash)).toBe(rounds);
    expect(hash).not.toContain(PASSWORD);
  });

  it('produces a hash that verifyPassword accepts only for the same password', async () => {
    const { hashPassword, verifyPassword } = await loadWithRounds(10);

    const hash = await hashPassword(PASSWORD);

    await expect(verifyPassword(PASSWORD, hash)).resolves.toBe(true);
    await expect(verifyPassword(`${PASSWORD}x`, hash)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    const { hashPassword } = await loadWithRounds(10);

    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);

    expect(first).not.toBe(second);
  });
});
