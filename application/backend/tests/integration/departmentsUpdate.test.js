import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { UNKNOWN_ID, createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  findDepartment,
  expectDepartment,
  expectNoInternals,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/** PATCH /api/v1/departments/:id: FR4, FR6, AC2, AC4, AC6, AC9. */
describe('PATCH /api/v1/departments/:id', () => {
  let api;
  let client;
  let target;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    client = departmentsClient(api, await createAdminSession());
    target = await createDepartment({ name: 'Before Name', description: 'Before text' });
  });

  async function expectUnchanged() {
    expect(await findDepartment(target.id)).toEqual(target);
  }

  describe('permitted fields', () => {
    it.each([
      ['name', { name: 'After Name' }],
      ['description', { description: 'After text' }],
      ['both', { name: 'After Name', description: 'After text' }],
    ])('updates %s and leaves everything else alone', async (_label, changes) => {
      const res = await client.update(target.id, changes);

      const expected = { name: target.name, description: target.description, ...changes };
      expectDepartment(res, { id: target.id, isActive: true, ...expected });
      const row = await findDepartment(target.id);
      expect(row).toMatchObject({ ...expected, isActive: true });
      expect(row.createdAt).toEqual(target.createdAt);
      expect(row.updatedAt.getTime()).toBeGreaterThan(target.updatedAt.getTime());
    });

    it('trims both fields and preserves casing and internal spaces', async () => {
      const res = await client.update(target.id, {
        name: '  Platform   ENGINEERING  ',
        description: '  Infra  team  ',
      });

      const expected = { name: 'Platform   ENGINEERING', description: 'Infra  team' };
      expectDepartment(res, expected);
      expect(await findDepartment(target.id)).toMatchObject(expected);
    });

    it.each([
      ['an empty string', ''],
      ['whitespace only', '   '],
      ['null', null],
    ])('clears the description with %s', async (_label, description) => {
      const res = await client.update(target.id, { description });

      expectDepartment(res, { name: target.name, description: null });
      expect((await findDepartment(target.id)).description).toBeNull();
    });

    it.each([
      ['upper case', 'BEFORE NAME'],
      ['lower case', 'before name'],
    ])('allows changing only the letter case of its own name to %s', async (_label, name) => {
      const res = await client.update(target.id, { name });

      expectDepartment(res, { id: target.id, name });
      expect((await findDepartment(target.id)).name).toBe(name);
    });

    it('accepts its own unchanged name alongside a new description', async () => {
      const res = await client.update(target.id, { name: target.name, description: 'New text' });

      expectDepartment(res, { name: target.name, description: 'New text' });
    });

    it('accepts emoji (valid surrogate pairs) in both fields', async () => {
      const changes = { name: 'Rocket \u{1F680}', description: 'Launch \u{1F389} team' };

      const res = await client.update(target.id, changes);

      expectDepartment(res, changes);
      expect(await findDepartment(target.id)).toMatchObject(changes);
    });

    it('accepts the maximum lengths', async () => {
      const changes = { name: 'n'.repeat(100), description: 'd'.repeat(500) };

      const res = await client.update(target.id, changes);

      expectDepartment(res, changes);
    });
  });

  describe('duplicate name (AC4)', () => {
    it.each([
      ['the same name', 'Finance'],
      ['another letter case', 'fINANCE'],
      ['surrounding whitespace', '  Finance  '],
    ])('returns 409 for %s and applies nothing', async (_label, name) => {
      const other = await createDepartment({ name: 'Finance' });

      const res = await client.update(target.id, { name, description: 'Must not be saved' });

      expectError(res, 409, 'CONFLICT');
      expectNoInternals(res);
      await expectUnchanged();
      expect(await findDepartment(other.id)).toEqual(other);
    });

    it('returns 409 when the name belongs to an inactive department', async () => {
      await createDepartment({ name: 'Archived', isActive: false });

      const res = await client.update(target.id, { name: 'ARCHIVED' });

      expectError(res, 409, 'CONFLICT');
      await expectUnchanged();
    });
  });

  describe('validation', () => {
    it.each([
      ['an empty body', {}],
      ['an empty name', { name: '' }],
      ['a whitespace-only name', { name: '   ' }],
      ['a null name', { name: null }],
      ['a numeric name', { name: 42 }],
      ['a 101-character name', { name: 'n'.repeat(101) }],
      ['a NUL character in the name', { name: 'a\u0000b' }],
      ['a 501-character description', { description: 'd'.repeat(501) }],
      ['a numeric description', { description: 42 }],
      ['a NUL character in the description', { description: 'a\u0000b' }],
      ['a lone surrogate in the name', { name: 'a\uD800' }],
      ['a lone surrogate in the description', { description: 'a\uD800' }],
      ['an array body', []],
    ])('returns 400 for %s', async (_label, body) => {
      const res = await client.update(target.id, body);

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it.each([
      ['isActive', false],
      ['id', '11111111-1111-4111-8111-111111111111'],
      ['createdAt', '2000-01-01T00:00:00.000Z'],
      ['updatedAt', '2000-01-01T00:00:00.000Z'],
      ['employees', []],
      ['unexpected', 'value'],
    ])('rejects %s instead of dropping it', async (field, value) => {
      // The valid field must not be applied when the request is rejected.
      const res = await client.update(target.id, { name: 'Sneaky Change', [field]: value });

      expectError(res, 400, 'VALIDATION_ERROR');
      await expectUnchanged();
    });

    it('returns 400 for a malformed id', async () => {
      const res = await client.update('not-a-uuid', { name: 'After Name' });

      expectError(res, 400, 'VALIDATION_ERROR');
    });
  });

  it('returns 404 for an unknown id and creates nothing', async () => {
    // Positive control: the route exists.
    expect((await client.update(target.id, { description: 'Ok' })).status).toBe(200);

    const res = await client.update(UNKNOWN_ID, { name: 'Ghost' });

    expectError(res, 404, 'NOT_FOUND');
    expect(await prisma.department.count()).toBe(1);
  });
});
