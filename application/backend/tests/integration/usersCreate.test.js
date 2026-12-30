import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser, CSRF_HEADER } from '../helpers/auth.js';
import { expectError, login } from '../helpers/authApi.js';
import {
  USERS_URL,
  VALID_PASSWORD,
  usersClient,
  createAdminSession,
  newUserBody,
  uniqueEmail,
  expectUser,
} from '../helpers/usersApi.js';
import { createApp } from '../../src/app.js';
import config from '../../src/config/index.js';

/** POST /api/v1/users: FR1, FR7, FR8, FR10, AC2, AC3, AC4, AC8. */
describe('POST /api/v1/users', () => {
  let api;
  let admin;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = usersClient(api, admin);
  });

  /** Only the signed-in administrator exists. */
  async function expectNothingCreated() {
    expect(await prisma.user.count()).toBe(1);
  }

  function stored(email) {
    return prisma.user.findUnique({ where: { email } });
  }

  describe('successful creation', () => {
    it.each(['HR', 'ADMIN'])('creates an active %s user with the public fields', async (role) => {
      const body = newUserBody({ name: 'Priya Sample', role });

      const res = await client.create(body);

      expectUser(res, { name: 'Priya Sample', email: body.email, role, isActive: true }, 201);
      expect(res.body.message).toBe('User created successfully');

      const row = await stored(body.email);
      expect(row).toMatchObject({
        id: res.body.data.id,
        name: 'Priya Sample',
        role,
        status: 'ACTIVE',
      });
    });

    it('trims the name and trims and lowercases the email', async () => {
      const email = uniqueEmail('mixed');

      const res = await client.create(
        newUserBody({ name: '  Priya Sample  ', email: `  ${email.toUpperCase()}  ` }),
      );

      expectUser(res, { name: 'Priya Sample', email }, 201);
      expect((await stored(email)).name).toBe('Priya Sample');
    });

    it.each([
      ['1 character', 'A'],
      ['100 characters', 'n'.repeat(100)],
      ['100 characters inside surrounding whitespace', `  ${'n'.repeat(100)}  `],
    ])('accepts a name of %s', async (_label, name) => {
      const res = await client.create(newUserBody({ name }));

      expectUser(res, { name: name.trim() }, 201);
    });
  });

  describe('password storage (AC4)', () => {
    it('stores only a bcrypt hash, using BCRYPT_ROUNDS', async () => {
      const body = newUserBody();

      const res = await client.create(body);

      expect(res.status).toBe(201);
      expect(JSON.stringify(res.body)).not.toContain(body.password);
      const row = await stored(body.email);
      expect(row.passwordHash).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/);
      expect(row.passwordHash).not.toContain(body.password);
      expect(bcrypt.getRounds(row.passwordHash)).toBe(config.BCRYPT_ROUNDS);
      await expect(bcrypt.compare(body.password, row.passwordHash)).resolves.toBe(true);
    });

    it('creates a user who can log in', async () => {
      const email = uniqueEmail('login');
      const created = await client.create(newUserBody({ email: email.toUpperCase() }));
      expect(created.status).toBe(201);

      const res = await login(api, email, VALID_PASSWORD);

      expect(res.status).toBe(200);
      expect(res.body.data.user).toMatchObject({ id: created.body.data.id, email, role: 'HR' });
    });

    it.each([
      ['exactly 12 characters', 'Abcdefgh1!xy'],
      ['exactly 72 bytes', `Aa1!${'a'.repeat(68)}`],
      // 4 ASCII bytes plus 34 two-byte characters: 38 characters, 72 bytes.
      ['exactly 72 bytes with multibyte characters', `Aa1!${'é'.repeat(34)}`],
      ['surrounding spaces', '  Synthetic-Spaced-Pass-1!  '],
    ])('accepts a password of %s and can log in with it', async (_label, password) => {
      const body = newUserBody({ password });

      const res = await client.create(body);

      expect(res.status, JSON.stringify(res.body)).toBe(201);
      expect((await login(api, body.email, password)).status).toBe(200);
    });

    it.each([
      ['11 characters', 'Abcdefgh1!x'],
      ['73 bytes', `Aa1!${'a'.repeat(69)}`],
      ['73 bytes in only 39 characters', `Aa1!x${'é'.repeat(34)}`],
      ['no uppercase letter', 'abcdefgh1!xyz'],
      ['no lowercase letter', 'ABCDEFGH1!XYZ'],
      ['no digit', 'Abcdefghij!xy'],
      ['no symbol', 'Abcdefgh12xyz'],
      ['an empty value', ''],
    ])('rejects a password with %s', async (_label, password) => {
      const res = await client.create(newUserBody({ password }));

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field.includes('password'))).toBe(true);
      if (password) expect(JSON.stringify(res.body)).not.toContain(password);
      await expectNothingCreated();
    });
  });

  describe('validation', () => {
    it.each(['name', 'email', 'password', 'role'])('requires %s', async (field) => {
      const body = newUserBody();
      delete body[field];

      const res = await client.create(body);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field.includes(field))).toBe(true);
      await expectNothingCreated();
    });

    it.each([
      ['an empty name', { name: '' }],
      ['a whitespace-only name', { name: '   ' }],
      ['a 101-character name', { name: 'n'.repeat(101) }],
      ['a numeric name', { name: 42 }],
      ['a null name', { name: null }],
      ['a malformed email', { email: 'not-an-email' }],
      ['a numeric email', { email: 42 }],
      ['a numeric password', { password: 123456789012 }],
      ['an unsupported role', { role: 'MANAGER' }],
      ['a lower-case role', { role: 'admin' }],
      ['an array role', { role: ['HR'] }],
    ])('rejects %s', async (_label, overrides) => {
      const res = await client.create(newUserBody(overrides));

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectNothingCreated();
    });

    it.each([
      ['passwordHash', '$2b$10$synthetic'],
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['status', 'INACTIVE'],
      ['isActive', false],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['unexpected', 'value'],
    ])('rejects the unsupported field %s', async (field, value) => {
      const res = await client.create(newUserBody({ [field]: value }));

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectNothingCreated();
    });

    // Malformed JSON is rejected before routing and is already covered by
    // authBodyErrors.test.js.
    it('rejects a body that is an array', async () => {
      const res = await api
        .post(USERS_URL)
        .set(CSRF_HEADER)
        .set('Cookie', admin.header)
        .set('Content-Type', 'application/json')
        .send('[]');

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectNothingCreated();
    });

    it('rejects a request with no body', async () => {
      const res = await api.post(USERS_URL).set(CSRF_HEADER).set('Cookie', admin.header);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectNothingCreated();
    });
  });

  describe('duplicate email (AC3)', () => {
    const EXISTING = 'taken@example.com';

    it.each([
      ['the same address', EXISTING],
      ['a different letter case', 'TaKeN@Example.COM'],
      ['surrounding whitespace', `  ${EXISTING}  `],
    ])('returns 409 for %s', async (_label, email) => {
      await createUser({ email: EXISTING });

      const res = await client.create(newUserBody({ email }));

      expectError(res, 409, 'CONFLICT');
      expect(await prisma.user.count()).toBe(2);
    });

    it('returns 409 when the address belongs to an inactive user', async () => {
      await createUser({ email: EXISTING, status: 'INACTIVE' });

      const res = await client.create(newUserBody({ email: EXISTING }));

      expectError(res, 409, 'CONFLICT');
      expect(await prisma.user.count()).toBe(2);
    });

    it('answers concurrent duplicate requests with one 201 and one 409', async () => {
      for (let iteration = 0; iteration < 3; iteration += 1) {
        const email = uniqueEmail('race');

        const responses = await Promise.all([
          client.create(newUserBody({ email })),
          client.create(newUserBody({ email: email.toUpperCase() })),
        ]);

        const [winner, loser] = [...responses].sort((a, b) => a.status - b.status);
        expect([winner.status, loser.status]).toEqual([201, 409]);
        expectError(loser, 409, 'CONFLICT');
        expect(await prisma.user.count({ where: { email } })).toBe(1);
      }
    });
  });
});
