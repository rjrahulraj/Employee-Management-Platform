import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, prisma } from '../helpers/db.js';

/** The approved audit_logs schema changes: AC2, AC3, AC4. */
describe('audit_logs schema', () => {
  beforeEach(async () => {
    await resetDb();
  });

  const minimal = { action: 'LOGIN_FAILED', entityType: 'USER' };

  // Catalog columns use types Prisma cannot read, hence the ::text casts.
  function columns() {
    return prisma.$queryRaw`
      SELECT column_name::text AS name, is_nullable::text AS nullable,
             data_type::text AS type, udt_name::text AS udt
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'audit_logs'`;
  }

  const column = async (name) => (await columns()).find((item) => item.name === name);

  it('AL-01 defaults outcome to SUCCESS and accepts FAILURE (AC2)', async () => {
    const defaulted = await prisma.auditLog.create({ data: minimal });
    const failed = await prisma.auditLog.create({ data: { ...minimal, outcome: 'FAILURE' } });

    expect(defaulted.outcome).toBe('SUCCESS');
    expect(failed.outcome).toBe('FAILURE');
  });

  it('AL-02 makes outcome a required enum of exactly SUCCESS and FAILURE (AC2)', async () => {
    const outcome = await column('outcome');

    expect(outcome).toBeDefined();
    expect(outcome.nullable).toBe('NO');
    const labels = await prisma.$queryRaw`
      SELECT e.enumlabel::text AS label FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = ${outcome.udt} ORDER BY e.enumsortorder`;
    expect(labels.map((row) => row.label).sort()).toEqual(['FAILURE', 'SUCCESS']);
  });

  it('AL-03 stores optional JSON metadata (AC2)', async () => {
    const metadata = { role: { from: 'HR', to: 'ADMIN' } };

    const without = await prisma.auditLog.create({ data: minimal });
    const withData = await prisma.auditLog.create({ data: { ...minimal, metadata } });

    expect(without.metadata).toBeNull();
    expect(withData.metadata).toEqual(metadata);
    expect((await column('metadata')).type).toBe('jsonb');
  });

  it('AL-04 allows an event without an entity id or actor (AC3)', async () => {
    const row = await prisma.auditLog.create({ data: minimal });

    expect(row.entityId).toBeNull();
    expect(row.userId).toBeNull();
  });

  it('AL-05 has exactly the approved columns, with no request context (AC4)', async () => {
    const names = (await columns()).map((item) => item.name).sort();

    expect(names).toEqual([
      'action',
      'created_at',
      'entity_id',
      'entity_type',
      'id',
      'metadata',
      'outcome',
      'user_id',
    ]);
  });
});
