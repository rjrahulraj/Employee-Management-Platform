import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { expectError, refresh } from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  findUser,
  countActiveTokens,
  seedSessions,
} from '../helpers/usersApi.js';
import { startBehindUserLocks } from '../helpers/locks.js';
import { rotateRefreshToken } from '../../src/services/refreshToken.service.js';
import { createApp } from '../../src/app.js';

/** Refresh-session revocation and atomicity: FR11, AC10. */
const REVOKING_CHANGES = [
  ['deactivation', 'HR', (c, id) => c.setStatus(id, { isActive: false })],
  ['promotion to ADMIN', 'HR', (c, id) => c.update(id, { role: 'ADMIN' })],
  ['demotion to HR', 'ADMIN', (c, id) => c.update(id, { role: 'HR' })],
  ['a role change with a rename', 'HR', (c, id) => c.update(id, { name: 'New', role: 'ADMIN' })],
];

/** Makes every UPDATE of refresh_tokens fail, so that revocation cannot succeed. */
async function breakRevocation() {
  await prisma.$executeRawUnsafe(`
    CREATE OR REPLACE FUNCTION test_fail_refresh_token_update() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'synthetic revocation failure';
    END;
    $$ LANGUAGE plpgsql`);
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER test_fail_refresh_token_update
    BEFORE UPDATE ON refresh_tokens
    FOR EACH ROW EXECUTE FUNCTION test_fail_refresh_token_update()`);
}

async function repairRevocation() {
  await prisma.$executeRawUnsafe(
    'DROP TRIGGER IF EXISTS test_fail_refresh_token_update ON refresh_tokens',
  );
  await prisma.$executeRawUnsafe('DROP FUNCTION IF EXISTS test_fail_refresh_token_update()');
}

describe('refresh session revocation', () => {
  let api;
  let client;

  beforeEach(async () => {
    // Also clears a trigger left behind by an interrupted run.
    await repairRevocation();
    await resetDb();
    api = request(createApp());
    client = usersClient(api, await createAdminSession());
  });

  afterEach(async () => {
    await repairRevocation();
  });

  describe.each(REVOKING_CHANGES)('%s', (_label, role, send) => {
    it('revokes all of the target’s sessions and nobody else’s', async () => {
      const target = await createUser({ role });
      const bystander = await createUser();
      const [first, second] = await seedSessions(target.id, 2);
      const rotated = await rotateRefreshToken(first.rawToken);
      const [other] = await seedSessions(bystander.id, 1);

      const res = await send(client, target.id);

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await countActiveTokens(target.id)).toBe(0);
      expect(await countActiveTokens(bystander.id)).toBe(1);
      expectError(await refresh(api, rotated.rawToken), 401, 'UNAUTHENTICATED');
      expectError(await refresh(api, second.rawToken), 401, 'UNAUTHENTICATED');
      expect((await refresh(api, other.rawToken)).status).toBe(200);
    });
  });

  it.each([
    ['a name change', (c, user) => c.update(user.id, { name: 'Another Name' })],
    ['an email change', (c, user) => c.update(user.id, { email: 'moved@example.com' })],
    ['repeating the current role', (c, user) => c.update(user.id, { role: user.role })],
    [
      'a rename that repeats the current role',
      (c, user) => c.update(user.id, { name: 'Another Name', role: user.role }),
    ],
    ['repeating the current status', (c, user) => c.setStatus(user.id, { isActive: true })],
  ])('revokes nothing for %s', async (_label, send) => {
    const target = await createUser();
    const [session] = await seedSessions(target.id, 2);

    const res = await send(client, target);

    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await countActiveTokens(target.id)).toBe(2);
    expect((await refresh(api, session.rawToken)).status).toBe(200);
  });

  describe('atomicity: a failed revocation rolls the change back', () => {
    it.each(REVOKING_CHANGES)('for %s', async (_label, role, send) => {
      const target = await createUser({ role });
      await seedSessions(target.id, 2);
      await breakRevocation();

      const failed = await send(client, target.id);

      expect(failed.status).toBeGreaterThanOrEqual(500);
      expect(failed.body.success).toBe(false);
      expect(await findUser(target.id)).toMatchObject({ role, status: 'ACTIVE' });
      expect(await countActiveTokens(target.id)).toBe(2);

      // Control: the same request succeeds once revocation works again.
      await repairRevocation();
      expect((await send(client, target.id)).status).toBe(200);
      expect(await countActiveTokens(target.id)).toBe(0);
    });
  });

  describe('a refresh still in progress', () => {
    it.each(REVOKING_CHANGES)('leaves no active session after %s', async (_label, role, send) => {
      const target = await createUser({ role });
      const [session] = await seedSessions(target.id, 1);

      const [, changed] = await startBehindUserLocks(
        [target.id],
        [() => refresh(api, session.rawToken), () => send(client, target.id)],
      );

      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      expect(await countActiveTokens(target.id)).toBe(0);
    });
  });
});
