import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import { createAdminSession } from '../helpers/usersApi.js';
import {
  departmentsClient,
  createDepartment,
  expectNoInternals,
  startBehindDepartmentTableLock,
} from '../helpers/departmentsApi.js';
import { createApp } from '../../src/app.js';

/** Concurrent requests for one name: FR6, AC4, spec section 9. */
describe('concurrent requests for the same department name', () => {
  let client;

  beforeEach(async () => {
    await resetDb();
    client = departmentsClient(request(createApp()), await createAdminSession());
  });

  const countNamed = (name) =>
    prisma.department.count({ where: { name: { equals: name, mode: 'insensitive' } } });

  function expectOneWinner(responses, successStatus) {
    const statuses = responses.map((res) => res.status).sort();
    expect(statuses).toEqual([successStatus, ...Array(responses.length - 1).fill(409)]);
    for (const res of responses.filter((r) => r.status === 409)) {
      expectError(res, 409, 'CONFLICT');
      expectNoInternals(res);
    }
  }

  it.each([
    ['identical names', ['Logistics', 'Logistics', 'Logistics', 'Logistics']],
    ['different casing and whitespace', ['Logistics', 'LOGISTICS', 'logistics', '  LoGiStIcS  ']],
  ])('creates exactly one department from %s', async (_label, names) => {
    const { responses, waiters } = await startBehindDepartmentTableLock(
      names.map((name) => () => client.create({ name })),
    );

    expectOneWinner(responses, 201);
    // Proves the requests were in flight together.
    expect(waiters).toBeGreaterThanOrEqual(2);
    expect(await countNamed('logistics')).toBe(1);
  });

  it('lets only one of two departments be renamed to the same name', async () => {
    const first = await createDepartment({ name: 'First' });
    const second = await createDepartment({ name: 'Second' });

    const { responses, waiters } = await startBehindDepartmentTableLock([
      () => client.update(first.id, { name: 'Shared Name' }),
      () => client.update(second.id, { name: 'SHARED NAME' }),
    ]);

    expectOneWinner(responses, 200);
    expect(waiters).toBeGreaterThanOrEqual(2);
    expect(await countNamed('shared name')).toBe(1);
  });

  it('holds across repeated unforced attempts', async () => {
    for (let iteration = 0; iteration < 5; iteration += 1) {
      const name = `Race ${iteration}`;

      const responses = await Promise.all([
        client.create({ name }),
        client.create({ name: name.toUpperCase() }),
        client.create({ name: name.toLowerCase() }),
      ]);

      expectOneWinner(responses, 201);
      expect(await countNamed(name)).toBe(1);
    }
  });
});
