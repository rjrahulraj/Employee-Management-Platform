import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createSession } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import {
  dashboardClient,
  expectDashboard,
  expectInvalidQuery,
  seedJoins,
  MESSAGES,
} from '../helpers/dashboardApi.js';
import { createApp } from '../../src/app.js';

/** GET /api/v1/dashboard/joining-trends: FR5, FR10, FR11, AC3, AC5, AC9. */

let client;
let department;

beforeEach(async () => {
  await resetDb();
  client = dashboardClient(request(createApp()), await createSession({ role: 'HR' }));
  department = await createDepartment();
});

const period = (name, count) => ({ period: name, count });
const join = (...dates) => seedJoins(department.id, dates);

async function expectTrends(query, expected) {
  expectDashboard(await client.trends(query), MESSAGES.trends, expected);
}

describe('grouping (AC3)', () => {
  beforeEach(async () => {
    // Inserted out of order, with gaps between the periods.
    await join('2026-01-20', '2024-11-05', '2025-12-31', '2026-01-01', '2025-02-10', '2026-01-31');
  });

  const MONTHS = [
    period('2024-11', 1),
    period('2025-02', 1),
    period('2025-12', 1),
    period('2026-01', 3),
  ];

  it.each([
    ['by default', {}],
    ['with groupBy=month', { groupBy: 'month' }],
  ])('groups by month %s, ascending, without filling gaps', async (_label, query) => {
    await expectTrends(query, MONTHS);
  });

  it('groups by year, ascending', async () => {
    await expectTrends({ groupBy: 'year' }, [
      period('2024', 1),
      period('2025', 2),
      period('2026', 3),
    ]);
  });
});

describe('which employees are counted', () => {
  it('counts inactive employees and those of inactive departments', async () => {
    const closed = await createDepartment({ isActive: false });
    await join('2026-03-01');
    await seedJoins(department.id, ['2026-03-02'], { status: 'INACTIVE' });
    await seedJoins(closed.id, ['2026-03-03'], { status: 'INACTIVE' });

    await expectTrends({}, [period('2026-03', 3)]);
  });

  it('groups and filters on the joining date, never on createdAt', async () => {
    await seedJoins(department.id, ['2023-04-10'], {
      createdAt: new Date('2026-08-01T00:00:00.000Z'),
    });

    await expectTrends({}, [period('2023-04', 1)]);
    await expectTrends({ from: '2023-04-01', to: '2023-04-30' }, [period('2023-04', 1)]);
    await expectTrends({ from: '2026-08-01', to: '2026-08-31' }, []);
  });

  it('applies no default date range', async () => {
    await join('1990-05-05', '2099-07-07');

    await expectTrends({}, [period('1990-05', 1), period('2099-07', 1)]);
  });

  it('keeps each day at a month or year edge in its own period', async () => {
    await join('2025-12-31', '2026-01-01', '2026-01-31', '2026-02-01');

    await expectTrends({}, [period('2025-12', 1), period('2026-01', 2), period('2026-02', 1)]);
    await expectTrends({ groupBy: 'year' }, [period('2025', 1), period('2026', 3)]);
  });
});

describe('date range (FR10)', () => {
  beforeEach(async () => {
    await join(
      '2025-12-31',
      '2026-01-14',
      '2026-01-15',
      '2026-01-31',
      '2026-02-01',
      '2026-03-10',
      '2026-03-11',
    );
  });

  it.each([
    [
      'from alone, inclusive',
      { from: '2026-01-15' },
      [period('2026-01', 2), period('2026-02', 1), period('2026-03', 2)],
    ],
    [
      'to alone, inclusive',
      { to: '2026-03-10' },
      [period('2025-12', 1), period('2026-01', 3), period('2026-02', 1), period('2026-03', 1)],
    ],
    [
      'both bounds, inclusive',
      { from: '2026-01-15', to: '2026-03-10' },
      [period('2026-01', 2), period('2026-02', 1), period('2026-03', 1)],
    ],
    ['from equal to to', { from: '2026-02-01', to: '2026-02-01' }, [period('2026-02', 1)]],
    ['from equal to to on an empty day', { from: '2026-02-02', to: '2026-02-02' }, []],
    ['a range after every join', { from: '2027-01-01' }, []],
    ['a range before every join', { to: '2025-01-01' }, []],
    [
      'a range grouped by year',
      { from: '2026-01-15', to: '2026-02-01', groupBy: 'year' },
      [period('2026', 3)],
    ],
    [
      'a very large range',
      { from: '0001-01-01', to: '9999-12-31', groupBy: 'year' },
      [period('2025', 1), period('2026', 6)],
    ],
  ])('applies %s', async (_label, query, expected) => {
    await expectTrends(query, expected);
  });

  it('accepts a leap day as a bound', async () => {
    await join('2024-02-29');

    await expectTrends({ from: '2024-02-29', to: '2024-02-29' }, [period('2024-02', 1)]);
  });
});

describe('empty datasets (AC5)', () => {
  it.each([
    ['by month', {}],
    ['by year', { groupBy: 'year' }],
    ['in a range', { from: '2026-01-01', to: '2026-12-31' }],
  ])('returns an empty list %s when there are no employees', async (_label, query) => {
    await expectTrends(query, []);
  });
});

describe('validation (AC9)', () => {
  describe.each(['from', 'to'])('%s', (parameter) => {
    it.each([
      '',
      '2026-02-30',
      '2025-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-01-00',
      '0000-01-01',
      '2026-1-5',
      '15-01-2026',
      '2026/01/15',
      '2026-01',
      '2026',
      '2026-01-15T00:00:00Z',
      'yesterday',
    ])('returns 400 for %j', async (value) => {
      expectInvalidQuery(await client.trends({ [parameter]: value }), parameter);
    });
  });

  it.each([
    ['2026-02-01', '2026-01-31', 'month'],
    ['2026-05-01', '2026-04-30', 'year'],
    ['2027-01-01', '2026-01-01', 'month'],
  ])('returns 400 for from=%s later than to=%s', async (from, to, groupBy) => {
    expectInvalidQuery(await client.trends({ from, to, groupBy }), 'from');
  });

  it.each(['', 'day', 'week', 'quarter', 'months', 'years', 'month,year', 'joiningDate'])(
    'returns 400 for groupBy=%j',
    async (groupBy) => {
      expectInvalidQuery(await client.trends({ groupBy }), 'groupBy');
    },
  );

  it.each([
    ['from', 'from=2026-01-01&from=2026-02-01'],
    ['to', 'to=2026-01-01&to=2026-02-01'],
    ['groupBy', 'groupBy=month&groupBy=year'],
  ])('returns 400 for a repeated %s', async (parameter, queryString) => {
    expectInvalidQuery(await client.get('joining-trends', queryString), parameter);
  });
});

describe('unknown parameters', () => {
  it.each(['status=ACTIVE', 'isActive=true', 'dateFrom=2030-01-01', 'limit=abc'])(
    'ignores %s',
    async (queryString) => {
      await seedJoins(department.id, ['2026-03-01'], { status: 'INACTIVE' });

      const res = await client.get('joining-trends', queryString);

      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual([period('2026-03', 1)]);
    },
  );
});
