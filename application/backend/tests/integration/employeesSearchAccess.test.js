import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { expectError } from '../helpers/authApi.js';
import { createSession } from '../helpers/usersApi.js';
import { employeesClient } from '../helpers/employeesApi.js';
import { setupEmployeeSearch, expectPage, idsOf } from '../helpers/employeeSearchApi.js';
import { createApp } from '../../src/app.js';

/**
 * Access control for search, filtering and sorting: FR11, AC9.
 *
 * The database has no role other than ADMIN and HR, so authentication can be
 * switched to a stub that reports one. While `hoisted.role` is null the real
 * middleware runs.
 */
const hoisted = vi.hoisted(() => ({ role: null }));

vi.mock('../../src/middleware/authenticate.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    authenticate: (req, res, next) => {
      if (hoisted.role === null) return actual.authenticate(req, res, next);
      req.user = { id: '11111111-1111-4111-8111-111111111111', role: hoisted.role };
      return next();
    },
  };
});

const VALID_QUERY = {
  search: 'marigold',
  isActive: 'true',
  sortBy: 'firstName',
  sortOrder: 'asc',
  page: 1,
  limit: 5,
};

const INVALID_QUERY = {
  sortBy: 'passwordHash',
  isActive: 'maybe',
  dateFrom: '2024-02-01',
  dateTo: '2024-01-01',
};

let ctx;
let target;

beforeEach(async () => {
  hoisted.role = null;
  ctx = await setupEmployeeSearch('ADMIN');
  target = await ctx.seed({ firstName: 'Marigold' });
  await ctx.seed();
});

function expectDenied(res, status, code) {
  expectError(res, status, code);
  expect(res.body.data).toBeUndefined();
  expect(res.body.meta).toBeUndefined();
  expect(res.body.error.details).toBeUndefined();
}

describe.each(['ADMIN', 'HR'])('searching as %s', (role) => {
  let client;

  beforeEach(async () => {
    client = employeesClient(request(createApp()), await createSession({ role }));
  });

  it('can search, filter and sort', async () => {
    const res = await client.list(VALID_QUERY);

    expectPage(res, { page: 1, limit: 5, total: 1, totalPages: 1 });
    expect(idsOf(res)).toEqual([target.id]);
  });

  it('is told that an invalid query is invalid', async () => {
    expectError(await client.list(INVALID_QUERY), 400, 'VALIDATION_ERROR');
  });
});

describe('callers without access (authorization runs before validation)', () => {
  it.each([
    ['a valid', VALID_QUERY],
    ['an invalid', INVALID_QUERY],
  ])('returns 401 without a session for %s query', async (_label, query) => {
    const res = await employeesClient(ctx.api).list(query);

    expectDenied(res, 401, 'UNAUTHENTICATED');
  });

  it.each([
    ['a valid', VALID_QUERY],
    ['an invalid', INVALID_QUERY],
  ])('returns 403 to any other role for %s query', async (_label, query) => {
    hoisted.role = 'OTHER';

    const res = await ctx.list(query);

    expectDenied(res, 403, 'FORBIDDEN');
  });
});
