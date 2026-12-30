import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import {
  UNKNOWN_ID,
  usersClient,
  createAdminSession,
  uniqueEmail,
  expectUser,
  findUser,
  countActiveTokens,
  seedSessions,
} from '../helpers/usersApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/users/:id: FR4, FR5, FR7, AC3, AC6, AC7, AC8. */
describe('PATCH /api/v1/users/:id', () => {
  let api;
  let client;
  let target;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    client = usersClient(api, await createAdminSession());
    target = await createUser({ name: 'Before Name', role: 'HR' });
  });

  async function expectUnchanged() {
    expect(await findUser(target.id)).toEqual(target);
  }

  describe('permitted fields', () => {
    it.each([
      ['name', { name: 'After Name' }],
      ['email', { email: 'after@example.com' }],
      ['role', { role: 'ADMIN' }],
      ['all three', { name: 'After Name', email: 'after@example.com', role: 'ADMIN' }],
    ])('updates %s and leaves everything else alone', async (_label, changes) => {
      const res = await client.update(target.id, changes);

      const expected = { name: target.name, email: target.email, role: target.role, ...changes };
      expectUser(res, { id: target.id, isActive: true, ...expected });
      const row = await findUser(target.id);
      expect(row).toMatchObject({ ...expected, status: 'ACTIVE' });
      expect(row.passwordHash).toBe(target.passwordHash);
      expect(row.createdAt).toEqual(target.createdAt);
    });

    it('trims the name and trims and lowercases the email', async () => {
      const email = uniqueEmail('renamed');

      const res = await client.update(target.id, {
        name: '  Trimmed Name  ',
        email: `  ${email.toUpperCase()}  `,
      });

      expectUser(res, { name: 'Trimmed Name', email });
      expect(await findUser(target.id)).toMatchObject({ name: 'Trimmed Name', email });
    });

    it('accepts the user’s own email in another letter case', async () => {
      const res = await client.update(target.id, { email: target.email.toUpperCase() });

      expectUser(res, { email: target.email });
    });
  });

  describe('validation', () => {
    it.each([
      ['an empty name', { name: '' }],
      ['a whitespace-only name', { name: '   ' }],
      ['a 101-character name', { name: 'n'.repeat(101) }],
      ['a numeric name', { name: 42 }],
      ['a malformed email', { email: 'not-an-email' }],
      ['a null email', { email: null }],
      ['an unsupported role', { role: 'MANAGER' }],
      ['an array role', { role: ['ADMIN'] }],
    ])('returns 400 for %s', async (_label, body) => {
      const res = await client.update(target.id, body);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it.each([
      ['passwordHash', '$2b$10$synthetic'],
      ['password', 'Synthetic-Changed-Pass-1!'],
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['status', 'INACTIVE'],
      ['isActive', false],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['unexpected', 'value'],
    ])('rejects %s instead of dropping it', async (field, value) => {
      // The valid field must not be applied when the request is rejected.
      const res = await client.update(target.id, { name: 'Sneaky Change', [field]: value });

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it('returns 400 for an empty body and changes nothing', async () => {
      await seedSessions(target.id);

      const res = await client.update(target.id, {});

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
      expect(await countActiveTokens(target.id)).toBe(2);
    });

    it('returns 400 for a malformed id', async () => {
      const res = await client.update('not-a-uuid', { name: 'After Name' });

      expectError(res, 400, 'VALIDATION_ERROR');
    });

    it('returns 404 for an unknown id', async () => {
      // Positive control: the route exists.
      expect((await client.update(target.id, { name: 'After Name' })).status).toBe(200);

      const res = await client.update(UNKNOWN_ID, { name: 'After Name' });

      expectError(res, 404, 'NOT_FOUND');
    });
  });

  describe('duplicate email (AC3)', () => {
    const TAKEN = 'taken@example.com';

    it.each([
      ['the same address', TAKEN],
      ['a different letter case', 'TaKeN@Example.COM'],
      ['surrounding whitespace', `  ${TAKEN}  `],
    ])('returns 409 for %s', async (_label, email) => {
      await createUser({ email: TAKEN });

      const res = await client.update(target.id, { email });

      expectError(res, 409, 'CONFLICT');
      await expectUnchanged();
    });

    it('applies no role change and revokes nothing when the email conflicts', async () => {
      await createUser({ email: TAKEN });
      await seedSessions(target.id);

      const res = await client.update(target.id, { email: TAKEN, role: 'ADMIN' });

      expectError(res, 409, 'CONFLICT');
      await expectUnchanged();
      expect(await countActiveTokens(target.id)).toBe(2);
    });

    it('lets only one of two concurrent updates claim an address', async () => {
      const other = await createUser();
      const email = uniqueEmail('contested');

      const responses = await Promise.all([
        client.update(target.id, { email }),
        client.update(other.id, { email }),
      ]);

      expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(await prisma.user.count({ where: { email } })).toBe(1);
    });
  });
});
