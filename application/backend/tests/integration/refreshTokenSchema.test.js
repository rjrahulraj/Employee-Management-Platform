import { describe, it, expect, beforeEach } from 'vitest';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';

/**
 * Integration tests for the RefreshToken schema and migration (AC4,
 * spec section 9). Runs against the real test database.
 *
 * These tests fail until:
 *  - prisma/schema.prisma defines model RefreshToken with the fields and
 *    relations in spec section 9, and
 *  - a new migration creating `refresh_tokens` has been generated and
 *    applied (globalSetup runs `prisma migrate deploy`).
 */

function makeHash() {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}

async function createToken(userId, overrides = {}) {
  return prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: makeHash(),
      familyId: randomUUID(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      ...overrides,
    },
  });
}

describe('RefreshToken schema (AC4)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('creates a refresh_tokens row with the expected default fields', async () => {
    const user = await createUser();
    const token = await createToken(user.id);

    expect(token.id).toBeTruthy();
    expect(token.userId).toBe(user.id);
    expect(token.tokenHash).toHaveLength(64);
    expect(token.revokedAt).toBeNull();
    expect(token.replacedById).toBeNull();
    expect(token.createdAt).toBeInstanceOf(Date);
  });

  it('rejects a duplicate tokenHash with a unique-constraint error (P2002)', async () => {
    const user = await createUser();
    const hash = makeHash();
    await createToken(user.id, { tokenHash: hash });

    await expect(createToken(user.id, { tokenHash: hash })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  it('rejects a token referencing a non-existent userId (FK violation)', async () => {
    await expect(
      createToken('00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow();
  });

  it('restricts deleting a user that still has refresh tokens', async () => {
    const user = await createUser();
    await createToken(user.id);

    await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toThrow();
  });

  it('allows deleting a user with no refresh tokens', async () => {
    const user = await createUser();
    await expect(prisma.user.delete({ where: { id: user.id } })).resolves.toBeDefined();
  });

  it('sets replacedById to null when the referenced successor token is deleted (SetNull)', async () => {
    const user = await createUser();
    const successor = await createToken(user.id);
    const original = await createToken(user.id, {
      replacedById: successor.id,
      revokedAt: new Date(),
    });

    await prisma.refreshToken.delete({ where: { id: successor.id } });

    const refetched = await prisma.refreshToken.findUnique({ where: { id: original.id } });
    expect(refetched.replacedById).toBeNull();
  });

  it('allows multiple tokens to share the same familyId', async () => {
    const user = await createUser();
    const familyId = randomUUID();
    const a = await createToken(user.id, { familyId });
    const b = await createToken(user.id, { familyId });

    const family = await prisma.refreshToken.findMany({ where: { familyId } });
    expect(family.map((t) => t.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('has an index on userId', async () => {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'refresh_tokens'`,
    );
    const defs = rows.map((r) => r.indexdef.toLowerCase());
    expect(defs.some((d) => d.includes('user_id'))).toBe(true);
  });

  it('has an index on familyId', async () => {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'refresh_tokens'`,
    );
    const defs = rows.map((r) => r.indexdef.toLowerCase());
    expect(defs.some((d) => d.includes('family_id'))).toBe(true);
  });

  it('has an index on expiresAt', async () => {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'refresh_tokens'`,
    );
    const defs = rows.map((r) => r.indexdef.toLowerCase());
    expect(defs.some((d) => d.includes('expires_at'))).toBe(true);
  });

  it('exposes refreshTokens on the related User', async () => {
    const user = await createUser();
    await createToken(user.id);

    const withTokens = await prisma.user.findUnique({
      where: { id: user.id },
      include: { refreshTokens: true },
    });
    expect(withTokens.refreshTokens).toHaveLength(1);
  });

  it('resetDb truncates refresh_tokens (test-reset helper updated for this feature)', async () => {
    const user = await createUser();
    await createToken(user.id);

    await resetDb();

    const count = await prisma.refreshToken.count().catch(() => -1);
    // -1 only if the table/model does not exist yet (red state); once
    // implemented this must be 0 after resetDb clears the table.
    expect(count).toBe(0);
  });
});
