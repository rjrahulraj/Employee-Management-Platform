import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { CSRF_HEADER } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession } from '../helpers/usersApi.js';
import {
  DEPARTMENTS_URL,
  departmentsClient,
  createDepartment,
  findDepartment,
  expectDepartment,
  expectNoInternals,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/** POST /api/v1/departments: FR1, FR6, FR10, AC2, AC4, AC9. */
describe('POST /api/v1/departments', () => {
  let api;
  let admin;
  let client;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = departmentsClient(api, admin);
  });

  async function expectCount(count) {
    expect(await prisma.department.count()).toBe(count);
  }

  describe('successful creation', () => {
    it('creates an active department and returns exactly the approved fields', async () => {
      const res = await client.create({
        name: 'Engineering',
        description: 'Software development department',
      });

      expectDepartment(
        res,
        { name: 'Engineering', description: 'Software development department', isActive: true },
        201,
      );
      const row = await findDepartment(res.body.data.id);
      expect(res.body.data).toEqual({
        id: row.id,
        name: row.name,
        description: row.description,
        isActive: true,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      });
    });

    it('trims both fields and preserves casing and internal spaces', async () => {
      const res = await client.create({
        name: '  Research   and DEVELOPMENT  ',
        description: '\t Two  spaces kept \n',
      });

      const expected = { name: 'Research   and DEVELOPMENT', description: 'Two  spaces kept' };
      expectDepartment(res, expected, 201);
      expect(await findDepartment(res.body.data.id)).toMatchObject(expected);
    });

    it.each([
      ['omitted', {}],
      ['an empty string', { description: '' }],
      ['whitespace only', { description: '   ' }],
      ['null', { description: null }],
    ])('stores a null description when it is %s', async (_label, extra) => {
      const res = await client.create({ name: 'No Description', ...extra });

      expectDepartment(res, { description: null }, 201);
      expect((await findDepartment(res.body.data.id)).description).toBeNull();
    });

    it.each([
      ['a 1-character name', { name: 'A' }],
      ['a 100-character name', { name: 'n'.repeat(100) }],
      ['a 100-character name inside whitespace', { name: `  ${'n'.repeat(100)}  ` }],
      ['a 500-character description', { name: 'Long', description: 'd'.repeat(500) }],
      [
        'a 500-character description inside whitespace',
        { name: 'Long', description: `  ${'d'.repeat(500)}  ` },
      ],
    ])('accepts %s', async (_label, body) => {
      const res = await client.create(body);

      expectDepartment(res, { name: body.name.trim() }, 201);
      expect(res.body.data.description).toBe(body.description?.trim() ?? null);
    });

    it('accepts emoji (valid surrogate pairs) in both fields', async () => {
      const body = { name: 'Rocket \u{1F680}', description: 'Launch \u{1F389} team' };

      const res = await client.create(body);

      expectDepartment(res, body, 201);
      expect(await findDepartment(res.body.data.id)).toMatchObject(body);
    });

    it('treats names differing only in internal spacing as different', async () => {
      await createDepartment({ name: 'Data Science' });

      expectDepartment(await client.create({ name: 'Data  Science' }), {}, 201);
      expectDepartment(await client.create({ name: 'DataScience' }), {}, 201);
      await expectCount(3);
    });
  });

  describe('validation', () => {
    it.each([
      ['a missing name', { description: 'No name' }, 'name'],
      ['an empty name', { name: '' }, 'name'],
      ['a whitespace-only name', { name: '   ' }, 'name'],
      ['a 101-character name', { name: 'n'.repeat(101) }, 'name'],
      ['a numeric name', { name: 42 }, 'name'],
      ['a null name', { name: null }, 'name'],
      ['an array name', { name: ['Engineering'] }, 'name'],
      ['a NUL character in the name', { name: 'Engi\u0000neering' }, 'name'],
      ['a 501-character description', { name: 'X', description: 'd'.repeat(501) }, 'description'],
      ['a numeric description', { name: 'X', description: 42 }, 'description'],
      ['a boolean description', { name: 'X', description: false }, 'description'],
      ['an object description', { name: 'X', description: { a: 1 } }, 'description'],
      ['a NUL character in the description', { name: 'X', description: 'a\u0000b' }, 'description'],
      ['a lone surrogate in the name', { name: 'a\uD800' }, 'name'],
      ['a lone surrogate in the description', { name: 'X', description: 'a\uD800' }, 'description'],
    ])('returns 400 for %s', async (_label, body, field) => {
      const res = await client.create(body);

      expectError(res, 400, 'VALIDATION_ERROR');
      expect(res.body.error.details.some((d) => d.field.includes(field))).toBe(true);
      await expectCount(0);
    });

    it.each([
      ['isActive', false],
      ['isActive', true],
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['employees', []],
      ['unexpected', 'value'],
    ])('rejects the unsupported field %s (%j)', async (field, value) => {
      const res = await client.create({ name: 'Sneaky', [field]: value });

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectCount(0);
    });

    it('returns 400 for a body that is an array', async () => {
      const res = await api
        .post(DEPARTMENTS_URL)
        .set(CSRF_HEADER)
        .set('Cookie', admin.header)
        .set('Content-Type', 'application/json')
        .send('[]');

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectCount(0);
    });

    it('returns 400 for a request with no body', async () => {
      const res = await api.post(DEPARTMENTS_URL).set(CSRF_HEADER).set('Cookie', admin.header);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectCount(0);
    });
  });

  describe('duplicate name (AC4)', () => {
    it.each([
      ['the same name', 'Human Resources'],
      ['lower case', 'human resources'],
      ['upper case', 'HUMAN RESOURCES'],
      ['mixed case', 'hUmAn ReSoUrCeS'],
      ['surrounding whitespace', '  Human Resources  '],
      ['another case and surrounding whitespace', '\t HUMAN resources \n'],
    ])('returns 409 for %s', async (_label, name) => {
      const existing = await createDepartment({ name: 'Human Resources' });

      const res = await client.create({ name });

      expectError(res, 409, 'CONFLICT');
      expectNoInternals(res);
      await expectCount(1);
      expect(await findDepartment(existing.id)).toEqual(existing);
    });

    it('returns 409 for a case variant of a non-ASCII name', async () => {
      await createDepartment({ name: 'Économie' });

      const res = await client.create({ name: 'économie' });

      expectError(res, 409, 'CONFLICT');
      await expectCount(1);
    });

    it('returns 409 when the name belongs to an inactive department', async () => {
      await createDepartment({ name: 'Archived', isActive: false });

      const res = await client.create({ name: 'archived' });

      expectError(res, 409, 'CONFLICT');
      await expectCount(1);
    });

    it.each([
      ['an underscore', 'R_D', 'RxD'],
      ['a percent sign', '100% Remote', '100 percent Remote'],
    ])('does not treat %s in a name as a wildcard', async (_label, name, lookAlike) => {
      await createDepartment({ name: lookAlike });

      const res = await client.create({ name });

      expectDepartment(res, { name }, 201);
    });
  });
});
