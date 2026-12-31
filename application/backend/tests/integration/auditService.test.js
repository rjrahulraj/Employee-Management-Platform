import { describe, it, expect, beforeEach } from 'vitest';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { auditRows } from '../helpers/auditApi.js';
import { recordAuditEvent } from '../../src/services/audit.service.js';

/** The audit service against the real database: AC1, AC2, AC8. */
describe('recordAuditEvent persistence', () => {
  let actor;

  beforeEach(async () => {
    await resetDb();
    actor = await createUser({ role: 'ADMIN' });
  });

  const event = () => ({
    actorId: actor.id,
    action: 'USER_UPDATED',
    entityType: 'USER',
    entityId: actor.id,
    metadata: { changedFields: ['name'] },
  });

  it('AL-21 stores actorId in userId, with outcome, metadata and timestamp (AC2)', async () => {
    const before = Date.now();

    await recordAuditEvent(event());

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: actor.id,
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: actor.id,
      outcome: 'SUCCESS',
      metadata: { changedFields: ['name'] },
    });
    expect(Math.abs(rows[0].createdAt.getTime() - before)).toBeLessThan(5000);
  });

  it('AL-22 takes part in the transaction of the client passed in (AC8)', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await recordAuditEvent(event(), tx);
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');
    expect(await auditRows()).toEqual([]);

    await prisma.$transaction((tx) => recordAuditEvent(event(), tx));
    expect(await auditRows()).toHaveLength(1);
  });
});
