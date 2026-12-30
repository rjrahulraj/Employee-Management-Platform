import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { resetDb, prisma } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamilyByToken,
  revokeAllUserTokens,
} from '../../src/services/refreshToken.service.js';

/**
 * Regression tests for revocation racing a rotation (Feature 04: AC6, AC8).
 * A revocation that starts while a rotation is uncommitted must not leave that
 * rotation's successor active.
 *
 * Each scenario runs twice: repeatedly with staggered start times, and once with
 * the interleaving forced by a database lock so the outcome does not depend on
 * machine speed.
 */

// Separate connection pool, so holding a lock cannot starve the code under test.
const observer = new PrismaClient();

const ITERATIONS = 30;
const MAX_OFFSET_MS = 12;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Each scenario prepares a session and returns the two competing operations,
 * plus the filter selecting the tokens that must all end up revoked.
 */
const scenarios = {
  'logout against a refresh of the same token': async () => {
    const user = await createUser();
    const { rawToken, familyId } = await issueRefreshToken(user.id);
    return {
      userId: user.id,
      mustBeRevoked: { familyId },
      rotate: () => rotateRefreshToken(rawToken),
      revoke: () => revokeFamilyByToken(rawToken),
      revocationStatus: 'fulfilled',
    };
  },
  'reuse of an old token against a refresh of the current one': async () => {
    const user = await createUser();
    const original = await issueRefreshToken(user.id);
    const current = await rotateRefreshToken(original.rawToken);
    return {
      userId: user.id,
      mustBeRevoked: { familyId: original.familyId },
      rotate: () => rotateRefreshToken(current.rawToken),
      revoke: () => rotateRefreshToken(original.rawToken),
      revocationStatus: 'rejected',
    };
  },
  'revokeAllUserTokens against a refresh': async () => {
    const user = await createUser();
    const { rawToken } = await issueRefreshToken(user.id);
    return {
      userId: user.id,
      mustBeRevoked: { userId: user.id },
      rotate: () => rotateRefreshToken(rawToken),
      revoke: () => revokeAllUserTokens(user.id),
      revocationStatus: 'fulfilled',
    };
  },
};

/** A rotation may win or be refused, but must not fail for any other reason. */
function expectExpectedOutcomes(rotation, revocation, revocationStatus) {
  if (rotation.status === 'rejected') {
    expect(rotation.reason).toMatchObject({ status: 401 });
  }
  expect(revocation.status).toBe(revocationStatus);
  if (revocation.status === 'rejected') {
    expect(revocation.reason).toMatchObject({ status: 401 });
  }
}

function countActive(where) {
  return prisma.refreshToken.count({ where: { ...where, revokedAt: null } });
}

/** Number of database sessions currently blocked on a lock. */
async function lockWaiters() {
  const [row] = await observer.$queryRaw`
    SELECT count(*)::int AS count FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return row.count;
}

/**
 * Holds a lock on the user row, which stalls a rotation before it can commit
 * (inserting the successor needs that row for its foreign-key check). The
 * revocation is started inside that window, then the lock is released.
 */
async function revokeWhileRotationIsUncommitted({ userId, rotate, revoke }) {
  let markLocked;
  let release;
  const locked = new Promise((resolve) => {
    markLocked = resolve;
  });
  const released = new Promise((resolve) => {
    release = resolve;
  });
  const holder = observer.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      markLocked();
      await released;
    },
    { timeout: 10000 },
  );
  await Promise.race([locked, holder]);

  const waitOptions = { timeout: 1000, interval: 10 };
  let rotation;
  let revocation;
  try {
    rotation = Promise.allSettled([rotate()]);
    await vi.waitFor(
      async () => expect(await lockWaiters()).toBeGreaterThanOrEqual(1),
      waitOptions,
    );

    let revocationSettled = false;
    revocation = Promise.allSettled([revoke()]).then((results) => {
      revocationSettled = true;
      return results;
    });
    // Release once the revocation is blocked too, or has finished by itself. A
    // timeout is not a failure: the assertions on the final state decide.
    await vi
      .waitFor(async () => {
        expect(revocationSettled || (await lockWaiters()) >= 2).toBe(true);
      }, waitOptions)
      .catch(() => {});
  } finally {
    release();
    await holder;
  }

  const [[rotationResult], [revocationResult]] = await Promise.all([rotation, revocation]);
  return [rotationResult, revocationResult];
}

describe('revocation racing a rotation (AC6, AC8)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await observer.$disconnect();
  });

  describe.each(Object.entries(scenarios))('%s', (_name, arrange) => {
    it(`leaves no active token across ${ITERATIONS} staggered attempts`, async () => {
      const survivors = [];

      for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
        const { rotate, revoke, revocationStatus, mustBeRevoked } = await arrange();
        const offsetMs = iteration % MAX_OFFSET_MS;

        const [rotation, revocation] = await Promise.allSettled([
          rotate(),
          delay(offsetMs).then(revoke),
        ]);

        expectExpectedOutcomes(rotation, revocation, revocationStatus);
        const active = await countActive(mustBeRevoked);
        if (active > 0) survivors.push({ iteration, offsetMs, active });
      }

      expect(survivors).toEqual([]);
    });

    it('leaves no active token when revocation starts before the rotation commits', async () => {
      const session = await arrange();

      const [rotation, revocation] = await revokeWhileRotationIsUncommitted(session);

      expectExpectedOutcomes(rotation, revocation, session.revocationStatus);
      expect(await countActive(session.mustBeRevoked)).toBe(0);
    });
  });
});
