import { describe, it, expect, beforeEach } from 'vitest';
import { createHash } from 'crypto';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { AppError } from '../../src/utils/AppError.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamilyByToken,
  revokeAllUserTokens,
  deleteExpiredTokens,
} from '../../src/services/refreshToken.service.js';

/**
 * Integration tests for src/services/refreshToken.service.js (AC5-AC10),
 * running against the real test database.
 */

function hashOf(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

describe('refreshToken.service', () => {
  beforeEach(async () => {
    await resetDb();
  });

  // -------------------------------------------------------------------
  // AC5 — issueRefreshToken
  // -------------------------------------------------------------------
  describe('issueRefreshToken (AC5)', () => {
    it('creates a new family with expiresAt = now + configured TTL (default 7 days)', async () => {
      const user = await createUser();
      const before = Date.now();

      const { rawToken, expiresAt, familyId } = await issueRefreshToken(user.id);

      expect(rawToken).toBeTypeOf('string');
      expect(familyId).toBeTruthy();
      const expectedMs = before + 7 * 24 * 60 * 60 * 1000;
      expect(expiresAt.getTime()).toBeGreaterThan(expectedMs - 5000);
      expect(expiresAt.getTime()).toBeLessThan(expectedMs + 5000);
    });

    it('persists only the SHA-256 hash of the raw token, never the raw value', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id);

      const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashOf(rawToken) } });
      expect(row).not.toBeNull();
      expect(row.tokenHash).not.toBe(rawToken);

      const allRows = await prisma.refreshToken.findMany();
      for (const r of allRows) {
        expect(r.tokenHash).not.toBe(rawToken);
      }
    });

    it('accepts an explicit familyId and expiresAt (used internally by rotation)', async () => {
      const user = await createUser();
      const familyId = '11111111-1111-1111-1111-111111111111';
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60);

      const result = await issueRefreshToken(user.id, { familyId, expiresAt });

      expect(result.familyId).toBe(familyId);
      expect(result.expiresAt.getTime()).toBe(expiresAt.getTime());
    });
  });

  // -------------------------------------------------------------------
  // AC6 — rotation success and inheritance
  // -------------------------------------------------------------------
  describe('rotateRefreshToken success (AC6)', () => {
    it('revokes the old token and links replacedById to the new token', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id);
      const oldHash = hashOf(rawToken);

      const { rawToken: newRaw } = await rotateRefreshToken(rawToken);

      const oldRow = await prisma.refreshToken.findUnique({ where: { tokenHash: oldHash } });
      const newRow = await prisma.refreshToken.findUnique({ where: { tokenHash: hashOf(newRaw) } });

      expect(oldRow.revokedAt).not.toBeNull();
      expect(oldRow.replacedById).toBe(newRow.id);
    });

    it('the successor shares the parent family and inherits its expiresAt exactly', async () => {
      const user = await createUser();
      const { rawToken, familyId, expiresAt } = await issueRefreshToken(user.id);

      const result = await rotateRefreshToken(rawToken);
      const newRow = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashOf(result.rawToken) },
      });

      expect(newRow.familyId).toBe(familyId);
      expect(newRow.expiresAt.getTime()).toBe(expiresAt.getTime());
      expect(result.expiresAt.getTime()).toBe(expiresAt.getTime());
    });

    it('returns the user associated with the token', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id);

      const { user: returnedUser } = await rotateRefreshToken(rawToken);

      expect(returnedUser.id).toBe(user.id);
      expect(returnedUser.passwordHash).toBeUndefined();
    });

    it('a family never has two simultaneously active tokens after a normal rotation', async () => {
      const user = await createUser();
      const { rawToken, familyId } = await issueRefreshToken(user.id);
      await rotateRefreshToken(rawToken);

      const active = await prisma.refreshToken.findMany({
        where: { familyId, revokedAt: null },
      });
      expect(active).toHaveLength(1);
    });
  });

  // -------------------------------------------------------------------
  // AC7 — rejections
  // -------------------------------------------------------------------
  describe('rotateRefreshToken rejections (AC7)', () => {
    it('rejects an unknown token with a 401 AppError', async () => {
      await expect(rotateRefreshToken('unknown-raw-token-value')).rejects.toMatchObject({
        status: 401,
      });
      await expect(rotateRefreshToken('unknown-raw-token-value')).rejects.toBeInstanceOf(AppError);
    });

    it('rejects an expired token with a 401 AppError', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(rotateRefreshToken(rawToken)).rejects.toMatchObject({ status: 401 });
    });

    it('rejects an already-revoked token with a 401 AppError', async () => {
      const user = await createUser();
      const { rawToken } = await issueRefreshToken(user.id);
      await revokeFamilyByToken(rawToken);

      await expect(rotateRefreshToken(rawToken)).rejects.toMatchObject({ status: 401 });
    });

    it('rejects when the user is not ACTIVE and revokes the whole family', async () => {
      const user = await createUser({ status: 'INACTIVE' });
      const { rawToken, familyId } = await issueRefreshToken(user.id);

      await expect(rotateRefreshToken(rawToken)).rejects.toMatchObject({ status: 401 });

      const family = await prisma.refreshToken.findMany({ where: { familyId } });
      for (const row of family) {
        expect(row.revokedAt).not.toBeNull();
      }
    });
  });

  // -------------------------------------------------------------------
  // AC8 — reuse detection
  // -------------------------------------------------------------------
  describe('reuse detection (AC8)', () => {
    it('reusing a rotated (now revoked) token revokes the entire family', async () => {
      const user = await createUser();
      const { rawToken: original, familyId } = await issueRefreshToken(user.id);
      await rotateRefreshToken(original); // successor now active, original revoked

      await expect(rotateRefreshToken(original)).rejects.toMatchObject({ status: 401 });

      const family = await prisma.refreshToken.findMany({ where: { familyId } });
      expect(family.every((row) => row.revokedAt !== null)).toBe(true);
    });

    it('after reuse revokes the family, the legitimate successor is also rejected', async () => {
      const user = await createUser();
      const { rawToken: original } = await issueRefreshToken(user.id);
      const { rawToken: successor } = await rotateRefreshToken(original);

      await rotateRefreshToken(original).catch(() => {}); // trigger reuse revocation

      await expect(rotateRefreshToken(successor)).rejects.toMatchObject({ status: 401 });
    });
  });

  // -------------------------------------------------------------------
  // AC9 — concurrency
  // -------------------------------------------------------------------
  describe('concurrent rotation (AC9)', () => {
    it('exactly one of two simultaneous rotations of the same token succeeds', async () => {
      const user = await createUser();
      const { rawToken, familyId } = await issueRefreshToken(user.id);

      const results = await Promise.allSettled([
        rotateRefreshToken(rawToken),
        rotateRefreshToken(rawToken),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const active = await prisma.refreshToken.findMany({ where: { familyId, revokedAt: null } });
      expect(active.length).toBeLessThanOrEqual(1);
    });
  });

  // -------------------------------------------------------------------
  // AC10 — revoke and cleanup helpers
  // -------------------------------------------------------------------
  describe('revokeFamilyByToken (AC10)', () => {
    it('is idempotent and silent for an unknown token', async () => {
      await expect(revokeFamilyByToken('does-not-exist')).resolves.not.toThrow();
      await expect(revokeFamilyByToken('does-not-exist')).resolves.not.toThrow();
    });

    it('revokes every active token in the family, and calling it again is a no-op', async () => {
      const user = await createUser();
      const { rawToken, familyId } = await issueRefreshToken(user.id);

      await revokeFamilyByToken(rawToken);
      let family = await prisma.refreshToken.findMany({ where: { familyId } });
      expect(family.every((r) => r.revokedAt !== null)).toBe(true);

      await expect(revokeFamilyByToken(rawToken)).resolves.not.toThrow();
      family = await prisma.refreshToken.findMany({ where: { familyId } });
      expect(family.every((r) => r.revokedAt !== null)).toBe(true);
    });
  });

  describe('revokeAllUserTokens (AC10)', () => {
    it("revokes all of a user's active tokens across multiple families", async () => {
      const user = await createUser();
      const { rawToken: t1 } = await issueRefreshToken(user.id);
      const { rawToken: t2 } = await issueRefreshToken(user.id); // separate family

      await revokeAllUserTokens(user.id);

      const rows = await prisma.refreshToken.findMany({ where: { userId: user.id } });
      expect(rows).toHaveLength(2);
      expect(rows.every((r) => r.revokedAt !== null)).toBe(true);
      // sanity: both original tokens were indeed persisted for this user
      expect(rows.map((r) => r.tokenHash).sort()).toEqual([hashOf(t1), hashOf(t2)].sort());
    });

    it('does not revoke tokens belonging to a different user', async () => {
      const userA = await createUser();
      const userB = await createUser();
      const { rawToken: tokenB } = await issueRefreshToken(userB.id);
      await issueRefreshToken(userA.id);

      await revokeAllUserTokens(userA.id);

      const rowB = await prisma.refreshToken.findUnique({ where: { tokenHash: hashOf(tokenB) } });
      expect(rowB.revokedAt).toBeNull();
    });
  });

  describe('deleteExpiredTokens (AC10)', () => {
    it('deletes only rows expired before the given cutoff', async () => {
      const user = await createUser();
      const { expiresAt: expiredAt } = await issueRefreshToken(user.id, {
        expiresAt: new Date(Date.now() - 1000 * 60),
      });
      await issueRefreshToken(user.id, { expiresAt: new Date(Date.now() + 1000 * 60 * 60) });

      const cutoff = new Date(Date.now());
      await deleteExpiredTokens(cutoff);

      const remaining = await prisma.refreshToken.findMany({ where: { userId: user.id } });
      expect(remaining).toHaveLength(1);
      expect(remaining[0].expiresAt.getTime()).toBeGreaterThan(cutoff.getTime());
      expect(expiredAt.getTime()).toBeLessThan(cutoff.getTime());
    });

    it('does not delete rows that expire after the cutoff', async () => {
      const user = await createUser();
      await issueRefreshToken(user.id, { expiresAt: new Date(Date.now() + 1000 * 60 * 60) });

      await deleteExpiredTokens(new Date(Date.now() - 1000 * 60 * 60));

      const remaining = await prisma.refreshToken.findMany({ where: { userId: user.id } });
      expect(remaining).toHaveLength(1);
    });
  });
});
