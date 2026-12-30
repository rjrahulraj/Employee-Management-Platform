import bcrypt from 'bcryptjs';
import config from '../config/index.js';

/**
 * Hashes a plaintext password with the configured bcrypt cost. Callers must
 * have enforced the 72-byte limit, because bcrypt ignores anything longer.
 * @param {string} plain
 * @returns {Promise<string>}
 */
export async function hashPassword(plain) {
  return bcrypt.hash(plain, config.BCRYPT_ROUNDS);
}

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
