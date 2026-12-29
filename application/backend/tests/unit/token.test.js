import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SignJWT, UnsecuredJWT, decodeJwt } from 'jose';

/**
 * Unit tests for src/utils/token.js (AC2 access tokens, AC3 refresh-token
 * primitives).
 *
 * Config is mocked so tests are independent of process.env and of the
 * authConfig tests. The secret, issuer and audience below are synthetic
 * fixtures, never real secrets.
 */
const SECRET = 'unit-test-only-access-secret-32bytes!!';
const ISSUER = 'employee-platform-api';
const AUDIENCE = 'employee-platform-web';

vi.mock('../../src/config/index.js', () => ({
  default: Object.freeze({
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: SECRET,
    JWT_ISSUER: ISSUER,
    JWT_AUDIENCE: AUDIENCE,
    ACCESS_TOKEN_TTL: '15m',
  }),
}));

let signAccessToken;
let verifyAccessToken;
let generateRefreshToken;
let hashRefreshToken;

beforeEach(async () => {
  vi.resetModules();
  ({ signAccessToken, verifyAccessToken, generateRefreshToken, hashRefreshToken } = await import(
    '../../src/utils/token.js'
  ));
});

const secretKey = new TextEncoder().encode(SECRET);

describe('signAccessToken / verifyAccessToken (AC2)', () => {
  it('signs a token that verifies successfully and returns the sub claim', async () => {
    const token = await signAccessToken({ sub: 'user-123' });
    const result = await verifyAccessToken(token);
    expect(result.sub).toBe('user-123');
  });

  it('signed token uses HS256 and carries only sub, iat, exp, iss, aud', async () => {
    const token = await signAccessToken({ sub: 'user-123' });
    const header = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
    expect(header.alg).toBe('HS256');

    const payload = decodeJwt(token);
    const claimKeys = Object.keys(payload).sort();
    expect(claimKeys).toEqual(['aud', 'exp', 'iat', 'iss', 'sub']);
  });

  it('does not embed role, email or other PII in the token', async () => {
    const token = await signAccessToken({ sub: 'user-123' });
    const payload = decodeJwt(token);
    expect(payload.role).toBeUndefined();
    expect(payload.email).toBeUndefined();
    expect(payload.name).toBeUndefined();
  });

  it('sets issuer and audience from config', async () => {
    const token = await signAccessToken({ sub: 'user-123' });
    const payload = decodeJwt(token);
    expect(payload.iss).toBe(ISSUER);
    expect(payload.aud).toBe(AUDIENCE);
  });

  it('rejects a tampered token (signature mismatch)', async () => {
    const token = await signAccessToken({ sub: 'user-123' });
    const tampered = token.slice(0, -2) + (token.slice(-2) === 'AA' ? 'BB' : 'AA');
    await expect(verifyAccessToken(tampered)).rejects.toThrow();
  });

  it('rejects a token signed with a different secret', async () => {
    const wrongKey = new TextEncoder().encode('a-completely-different-secret-value-32b');
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-123')
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(wrongKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects an expired token', async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-123')
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1800)
      .sign(secretKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects a token with the wrong issuer', async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-123')
      .setIssuer('someone-elses-issuer')
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secretKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects a token with the wrong audience', async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-123')
      .setIssuer(ISSUER)
      .setAudience('someone-elses-audience')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secretKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects an unsecured "alg: none" token', async () => {
    const token = new UnsecuredJWT({ sub: 'user-123', iss: ISSUER, aud: AUDIENCE })
      .setIssuedAt()
      .setExpirationTime('15m')
      .encode();

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects a token signed with a different algorithm (HS384)', async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS384' })
      .setSubject('user-123')
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secretKey);

    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('rejects a malformed token string', async () => {
    await expect(verifyAccessToken('not-a-jwt-at-all')).rejects.toThrow();
  });

  it('rejects an empty string', async () => {
    await expect(verifyAccessToken('')).rejects.toThrow();
  });
});

describe('generateRefreshToken (AC3)', () => {
  it('generates a base64url string decoding to 32 bytes (256 bits)', () => {
    const raw = generateRefreshToken();
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = Buffer.from(raw, 'base64url');
    expect(decoded.length).toBe(32);
  });

  it('generates unique values across calls', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateRefreshToken()));
    expect(tokens.size).toBe(50);
  });
});

describe('hashRefreshToken (AC3)', () => {
  it('produces a deterministic SHA-256 hex digest', async () => {
    const { createHash } = await import('crypto');
    const raw = generateRefreshToken();
    const expected = createHash('sha256').update(raw).digest('hex');
    expect(hashRefreshToken(raw)).toBe(expected);
  });

  it('produces a 64-character lowercase hex string', () => {
    const raw = generateRefreshToken();
    const hash = hashRefreshToken(raw);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic: hashing the same raw token twice yields the same hash', () => {
    const raw = generateRefreshToken();
    expect(hashRefreshToken(raw)).toBe(hashRefreshToken(raw));
  });

  it('different raw tokens hash to different values', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(hashRefreshToken(a)).not.toBe(hashRefreshToken(b));
  });

  it('never returns the raw token itself', () => {
    const raw = generateRefreshToken();
    expect(hashRefreshToken(raw)).not.toBe(raw);
  });
});
