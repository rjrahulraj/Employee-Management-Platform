import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import { recordAuditEvent } from '../../src/services/audit.service.js';

/**
 * Unit tests for the audit service contract (AC1-AC4, AC9). The Prisma client is
 * a fake, so nothing here touches a database.
 */

const defaultClient = vi.hoisted(() => ({ auditLog: {} }));

vi.mock('../../src/config/prisma.js', () => ({ default: defaultClient }));

const ACTOR = '11111111-1111-4111-8111-111111111111';
const ENTITY = '22222222-2222-4222-8222-222222222222';
const FROM = '33333333-3333-4333-8333-333333333333';
const TO = '44444444-4444-4444-8444-444444444444';

const KNOWN_FIELDS = [
  'name',
  'email',
  'description',
  'firstName',
  'lastName',
  'phone',
  'designation',
  'dateOfJoining',
];

function fakeClient() {
  return {
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

/** The rows handed to the client, whichever write method was used. */
function written(client) {
  return [
    ...client.auditLog.create.mock.calls.map(([args]) => args.data),
    ...client.auditLog.createMany.mock.calls.flatMap(([args]) => [args.data].flat()),
  ];
}

/** What the database would hold: omitted columns take their defaults. */
function stored(client) {
  const rows = written(client);
  expect(rows).toHaveLength(1);
  const [data] = rows;
  const isNull = [undefined, null, Prisma.DbNull, Prisma.JsonNull].includes(data.metadata);
  return {
    userId: data.userId ?? null,
    action: data.action,
    entityType: data.entityType,
    entityId: data.entityId ?? null,
    outcome: data.outcome ?? 'SUCCESS',
    metadata: isNull ? null : data.metadata,
  };
}

const baseEvent = (overrides = {}) => ({
  actorId: ACTOR,
  action: 'USER_UPDATED',
  entityType: 'USER',
  entityId: ENTITY,
  ...overrides,
});

async function record(overrides) {
  const client = fakeClient();
  await recordAuditEvent(baseEvent(overrides), client);
  return stored(client);
}

beforeEach(() => {
  Object.assign(defaultClient.auditLog, fakeClient().auditLog);
});

describe('recordAuditEvent', () => {
  it('AL-10 writes the event through the client passed in (AC2, AC8)', async () => {
    const client = fakeClient();

    await recordAuditEvent(baseEvent({ outcome: 'SUCCESS' }), client);

    expect(stored(client)).toEqual({
      userId: ACTOR,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: ENTITY,
      outcome: 'SUCCESS',
      metadata: null,
    });
    expect(written(defaultClient)).toEqual([]);
  });

  it('AL-11 uses the application Prisma client by default (AC1)', async () => {
    await recordAuditEvent(baseEvent());

    expect(stored(defaultClient)).toMatchObject({ userId: ACTOR, action: 'USER_UPDATED' });
  });

  it('AL-12 defaults the outcome to SUCCESS and keeps FAILURE (AC2)', async () => {
    expect((await record()).outcome).toBe('SUCCESS');
    expect((await record({ outcome: 'FAILURE' })).outcome).toBe('FAILURE');
  });

  it('AL-13 trims and upper-cases the action and entity type (AC1)', async () => {
    const row = await record({ action: '  user_updated ', entityType: ' User ' });

    expect(row).toMatchObject({ action: 'USER_UPDATED', entityType: 'USER' });
  });

  it('AL-14 accepts a null actor and a null entity id (AC3)', async () => {
    const row = await record({
      actorId: null,
      action: 'LOGIN_FAILED',
      entityId: null,
      outcome: 'FAILURE',
    });

    expect(row).toMatchObject({ userId: null, entityId: null, outcome: 'FAILURE' });
  });

  it.each([
    ['every known field name', { changedFields: KNOWN_FIELDS }],
    ['a role transition', { role: { from: 'HR', to: 'ADMIN' } }],
    ['a department transition', { departmentId: { from: FROM, to: TO } }],
  ])('AL-15 keeps allowlisted metadata: %s (AC4)', async (_label, metadata) => {
    expect((await record({ metadata })).metadata).toEqual(metadata);
  });

  it('AL-16 drops every metadata key outside the allowlist (AC4)', async () => {
    const row = await record({
      metadata: {
        changedFields: ['name'],
        password: 'Synthetic-Secret-1!',
        passwordHash: '$2b$12$syntheticsynthetic',
        accessToken: 'synthetic-access-token',
        refreshToken: 'synthetic-refresh-token',
        authorization: 'Bearer synthetic',
        cookie: 'accessToken=synthetic',
        email: 'leak@example.com',
        name: 'Private Person',
        phone: '+910000000000',
        ipAddress: '203.0.113.7',
        body: { password: 'Synthetic-Secret-1!' },
      },
    });

    expect(row.metadata).toEqual({ changedFields: ['name'] });
  });

  it('AL-17 keeps only known field names in changedFields (AC4)', async () => {
    const row = await record({
      metadata: {
        changedFields: [
          'name',
          'password',
          'passwordHash',
          'token',
          'leak@example.com',
          { password: 'Synthetic-Secret-1!' },
          'role',
          'departmentId',
          'phone',
        ],
      },
    });

    expect([...row.metadata.changedFields].sort()).toEqual(['name', 'phone']);
    expect(Object.keys(row.metadata)).toEqual(['changedFields']);
  });

  it.each([
    ['role', { from: 'HR', to: 'ADMIN' }],
    ['departmentId', { from: FROM, to: TO }],
  ])('AL-18 keeps only from and to inside %s (AC4)', async (key, transition) => {
    const row = await record({
      metadata: { [key]: { ...transition, password: 'Synthetic-Secret-1!', token: 'synthetic' } },
    });

    expect(row.metadata).toEqual({ [key]: transition });
  });

  it.each([
    ['omitted', undefined],
    ['null', null],
    ['an empty object', {}],
    ['only disallowed keys', { password: 'Synthetic-Secret-1!', email: 'leak@example.com' }],
  ])('AL-19 stores %s metadata as null (AC4)', async (_label, metadata) => {
    expect((await record({ metadata })).metadata).toBeNull();
  });

  it('AL-20 propagates a persistence error to the caller (AC9)', async () => {
    const client = fakeClient();
    const failure = new Error('synthetic persistence failure');
    client.auditLog.create.mockRejectedValue(failure);
    client.auditLog.createMany.mockRejectedValue(failure);

    await expect(recordAuditEvent(baseEvent(), client)).rejects.toThrow(
      'synthetic persistence failure',
    );
  });
});
