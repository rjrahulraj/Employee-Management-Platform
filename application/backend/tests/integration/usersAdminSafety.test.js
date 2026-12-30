import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  expectUser,
  findUser,
  countActiveAdmins,
  countActiveTokens,
} from '../helpers/usersApi.js';
import { startBehindUserLocks } from '../helpers/locks.js';
import { createApp } from '../../src/app.js';

/**
 * Administrator safety rules: AC9, plus the approved clarifications on 409,
 * self-demotion, no-op changes and concurrency (spec section 7).
 */
describe('administrator safety', () => {
  let api;
  let admin;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession({ name: 'First Admin' });
    client = usersClient(api, admin);
  });

  async function expectAdminUntouched() {
    expect(await findUser(admin.user.id)).toEqual(admin.user);
    expect(await countActiveTokens(admin.user.id)).toBe(1);
  }

  describe('self-deactivation', () => {
    it.each([
      ['is the only admin', 0],
      ['is one of two active admins', 1],
    ])('returns 409 when the caller %s', async (_label, otherAdmins) => {
      for (let index = 0; index < otherAdmins; index += 1) await createUser({ role: 'ADMIN' });

      const res = await client.setStatus(admin.user.id, { isActive: false });

      expectError(res, 409, 'CONFLICT');
      await expectAdminUntouched();
    });

    it('cannot be bypassed with an upper-case id', async () => {
      await createUser({ role: 'ADMIN' });

      const res = await client.setStatus(admin.user.id.toUpperCase(), { isActive: false });

      // Either refusing the id format or applying the rule keeps the account safe.
      expect([400, 409]).toContain(res.status);
      await expectAdminUntouched();
    });
  });

  describe('last active administrator', () => {
    it.each([
      ['no other user', []],
      ['only an inactive admin', [{ role: 'ADMIN', status: 'INACTIVE' }]],
      ['only active HR users', [{ role: 'HR' }, { role: 'HR' }]],
    ])('cannot demote itself when there is %s', async (_label, others) => {
      for (const overrides of others) await createUser(overrides);

      const res = await client.update(admin.user.id, { role: 'HR' });

      expectError(res, 409, 'CONFLICT');
      await expectAdminUntouched();
    });

    it('applies none of a rejected combined update', async () => {
      const res = await client.update(admin.user.id, { name: 'Renamed', role: 'HR' });

      expectError(res, 409, 'CONFLICT');
      await expectAdminUntouched();
    });

    it('cannot demote itself after deactivating the only other admin', async () => {
      const other = await createUser({ role: 'ADMIN' });
      expect((await client.setStatus(other.id, { isActive: false })).status).toBe(200);

      const res = await client.update(admin.user.id, { role: 'HR' });

      expectError(res, 409, 'CONFLICT');
      await expectAdminUntouched();
    });
  });

  describe('allowed changes', () => {
    it('lets an admin demote itself when another active admin remains', async () => {
      await createUser({ role: 'ADMIN' });

      const res = await client.update(admin.user.id, { role: 'HR' });

      expectUser(res, { id: admin.user.id, role: 'HR', isActive: true });
      expect(await countActiveAdmins()).toBe(1);
      expect(await countActiveTokens(admin.user.id)).toBe(0);
      // The new role applies to the very next request.
      expectError(await client.list(), 403, 'FORBIDDEN');
    });

    it.each([
      ['demote', (c, id) => c.update(id, { role: 'HR' }), { role: 'HR', isActive: true }],
      [
        'deactivate',
        (c, id) => c.setStatus(id, { isActive: false }),
        { role: 'ADMIN', isActive: false },
      ],
    ])('lets an admin %s another admin', async (_label, send, expected) => {
      const other = await createUser({ role: 'ADMIN' });

      const res = await send(client, other.id);

      expectUser(res, { id: other.id, ...expected });
      expect(await countActiveAdmins()).toBe(1);
    });

    it('lets the only active admin demote an inactive admin', async () => {
      const dormant = await createUser({ role: 'ADMIN', status: 'INACTIVE' });

      const res = await client.update(dormant.id, { role: 'HR' });

      expectUser(res, { id: dormant.id, role: 'HR', isActive: false });
      expect(await countActiveAdmins()).toBe(1);
    });

    it('lets the only admin change its own name and email', async () => {
      const changes = { name: 'Renamed Admin', email: 'renamed.admin@example.com' };

      const res = await client.update(admin.user.id, changes);

      expectUser(res, { ...changes, role: 'ADMIN' });
      expect(await countActiveTokens(admin.user.id)).toBe(1);
    });

    it.each([
      ['its current role', (c, id) => c.update(id, { role: 'ADMIN' })],
      ['its current status', (c, id) => c.setStatus(id, { isActive: true })],
    ])('treats the only admin repeating %s as a no-op', async (_label, send) => {
      const res = await send(client, admin.user.id);

      expectUser(res, { role: 'ADMIN', isActive: true });
      await expectAdminUntouched();
    });
  });

  describe('concurrent changes never leave zero active admins', () => {
    const demote = (by, id) => () => by.update(id, { role: 'HR' });
    const deactivate = (by, id) => () => by.setStatus(id, { isActive: false });

    // The loser may be refused by the safety rule (409), or because the winner
    // already removed its access (401 deactivated, 403 demoted). An admin
    // demoting itself keeps its access, so only 409 applies there.
    const scenarios = [
      ['each demotes the other', demote, demote, false, [401, 403, 409]],
      ['each deactivates the other', deactivate, deactivate, false, [401, 403, 409]],
      ['one demotes while the other deactivates', demote, deactivate, false, [401, 403, 409]],
      ['each demotes itself', demote, demote, true, [409]],
    ];

    async function arrange(first, second, onSelf) {
      await resetDb();
      const a = await createAdminSession();
      const b = await createAdminSession();
      return {
        ids: [a.user.id, b.user.id],
        operations: [
          first(usersClient(api, a), onSelf ? a.user.id : b.user.id),
          second(usersClient(api, b), onSelf ? b.user.id : a.user.id),
        ],
      };
    }

    async function expectOneWinner(responses, loserStatuses) {
      const statuses = responses.map((res) => res.status);
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(loserStatuses).toContain(statuses.find((status) => status !== 200));
      expect(await countActiveAdmins()).toBe(1);
    }

    describe.each(scenarios)('%s', (_name, first, second, onSelf, loserStatuses) => {
      it('when both requests are in flight before either commits', async () => {
        const { ids, operations } = await arrange(first, second, onSelf);

        const responses = await startBehindUserLocks(ids, operations);

        await expectOneWinner(responses, loserStatuses);
      });

      it('across repeated unforced attempts', async () => {
        for (let iteration = 0; iteration < 10; iteration += 1) {
          const { operations } = await arrange(first, second, onSelf);

          const responses = await Promise.all(operations.map((operation) => operation()));

          await expectOneWinner(responses, loserStatuses);
        }
      });
    });
  });
});
