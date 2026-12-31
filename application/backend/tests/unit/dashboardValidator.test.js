import { describe, it, expect } from 'vitest';
import {
  joiningTrendsQuerySchema,
  recentEmployeesQuerySchema,
} from '../../src/validators/dashboard.validator.js';

/** Unit tests for src/validators/dashboard.validator.js (Feature 09, AC9). */

/** Asserts the parse failed and that the named field was reported. */
function expectFieldError(result, field) {
  expect(result.success).toBe(false);
  expect(result.error.issues.map((issue) => issue.path[0])).toContain(field);
}

describe('joiningTrendsQuerySchema', () => {
  it('groups by month and sets no date range by default', () => {
    expect(joiningTrendsQuerySchema.parse({})).toEqual({ groupBy: 'month' });
  });

  it.each([
    [{ from: '2026-01-01' }],
    [{ to: '2026-12-31' }],
    [{ from: '2026-03-15', to: '2026-03-15' }],
    [{ from: '2024-02-29', to: '9999-12-31', groupBy: 'year' }],
  ])('accepts %o', (query) => {
    expect(joiningTrendsQuerySchema.parse(query)).toEqual({ groupBy: 'month', ...query });
  });

  it.each([
    ['empty', ''],
    ['not a calendar date', '2026-02-30'],
    ['year 0000', '0000-01-01'],
    ['in another format', '01/02/2026'],
    ['with a time', '2026-01-01T00:00:00Z'],
    ['repeated', ['2026-01-01', '2026-02-01']],
  ])('rejects a from or to that is %s', (_case, value) => {
    expectFieldError(joiningTrendsQuerySchema.safeParse({ from: value }), 'from');
    expectFieldError(joiningTrendsQuerySchema.safeParse({ to: value }), 'to');
  });

  it('reports a from later than to on from', () => {
    const result = joiningTrendsQuerySchema.safeParse({ from: '2026-02-01', to: '2026-01-31' });
    expectFieldError(result, 'from');
  });

  it.each(['', 'day', 'Month', ['month', 'year']])('rejects groupBy %j', (groupBy) => {
    expectFieldError(joiningTrendsQuerySchema.safeParse({ groupBy }), 'groupBy');
  });

  it('strips unknown parameters', () => {
    expect(joiningTrendsQuerySchema.parse({ page: '2' })).toEqual({ groupBy: 'month' });
  });
});

describe('recentEmployeesQuerySchema', () => {
  it('defaults the limit to 5', () => {
    expect(recentEmployeesQuerySchema.parse({})).toEqual({ limit: 5 });
  });

  it.each(['1', '20'])('accepts limit %s as a number', (limit) => {
    expect(recentEmployeesQuerySchema.parse({ limit })).toEqual({ limit: Number(limit) });
  });

  it.each(['', '0', '-1', '21', '1.5', 'abc', ['1', '2']])('rejects limit %j', (limit) => {
    expectFieldError(recentEmployeesQuerySchema.safeParse({ limit }), 'limit');
  });

  it('strips unknown parameters', () => {
    expect(recentEmployeesQuerySchema.parse({ sortBy: 'firstName' })).toEqual({ limit: 5 });
  });
});
