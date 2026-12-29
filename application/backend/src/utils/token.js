import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, createHash } from 'crypto';
import config from '../config/index.js';

/**
 * Access-token and refresh-token primitives (Feature 03).
 *
 * Access tokens are short-lived HS256 JWTs carrying only `sub`, `iat`,
 * `exp`, `iss` and `aud` — no role, email or other PII. The algorithm is
 * fixed on both sign and verify; it is never read from the token header.
 *
 * Refresh tokens are opaque, random, 256-bit values. Only their SHA-256
 * hash is ever persisted; the raw value exists solely in the response
 * cookie and the caller's hands.
 */

function getSecretKey() {
  return new TextEncoder().encode(config.JWT_ACCESS_SECRET);
}

/**
 * Signs a short-lived access token for the given subject (user id).
 * @param {{ sub: string }} payload
 * @returns {Promise<string>} the signed JWT
 */
export async function signAccessToken({ sub }) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(config.JWT_ISSUER)
    .setAudience(config.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.ACCESS_TOKEN_TTL)
    .sign(getSecretKey());
}

/**
 * Verifies an access token: signature, algorithm (HS256 only), issuer,
 * audience and expiry. Rejects on any mismatch, tampering or malformed
 * input.
 * @param {string} token
 * @returns {Promise<{ sub: string, iat: number, exp: number, iss: string, aud: string }>}
 */
export async function verifyAccessToken(token) {
  const { payload } = await jwtVerify(token, getSecretKey(), {
    algorithms: ['HS256'],
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
  });

  return {
    sub: payload.sub,
    iat: payload.iat,
    exp: payload.exp,
    iss: payload.iss,
    aud: payload.aud,
  };
}

/**
 * Generates a cryptographically random, opaque refresh token (256-bit,
 * base64url-encoded).
 * @returns {string}
 */
export function generateRefreshToken() {
  return randomBytes(32).toString('base64url');
}

/**
 * Hashes a raw refresh token with SHA-256 for storage/lookup. The raw
 * value itself is never persisted.
 * @param {string} rawToken
 * @returns {string} 64-character lowercase hex digest
 */
export function hashRefreshToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}
