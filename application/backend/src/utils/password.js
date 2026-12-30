import bcrypt from 'bcryptjs';

/**
 * Checks a plaintext password against a stored bcrypt hash. The cost factor
 * is read from the hash itself.
 * @param {string} plain
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}
