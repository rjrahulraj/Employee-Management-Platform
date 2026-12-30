import { expect, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';

/**
 * Forces concurrent requests to overlap, so race tests do not depend on machine
 * speed (same technique as refreshTokenRevocationRace.test.js).
 */

const WAIT_OPTIONS = { timeout: 1000, interval: 10 };

/**
 * Makes a change to a user in a transaction that holds the user's session lock,
 * starts the operation while that change is still uncommitted, and commits once
 * the operation is queued on the lock or has finished without waiting for it.
 *
 * `waitedForLock` tells whether the two really overlapped on the lock. Callers
 * must assert it, otherwise a test could pass without any overlap.
 *
 * The lock key mirrors withUserSessionLock (refreshToken.service.js). If the two
 * drift apart, `waitedForLock` is false and the caller's test fails.
 *
 * @param {string} userId
 * @param {(tx: import('@prisma/client').Prisma.TransactionClient) => Promise<void>} change
 * @param {() => PromiseLike<any>} operation
 * @param {{ holdMs?: number }} [options] - how much longer to keep the lock once
 *   the operation is queued on it.
 * @returns {Promise<{ result: any, waitedForLock: boolean, tokenIdsAtCommit: string[] }>}
 *   tokenIdsAtCommit lists the user's refresh tokens that already existed just
 *   before the change was committed.
 */
export async function commitChangeDuring(userId, change, operation, { holdMs = 0 } = {}) {
  // Separate connection pool, so holding a lock cannot starve the code under test.
  const observer = new PrismaClient();

  let markReady;
  let release;
  const ready = new Promise((resolve) => {
    markReady = resolve;
  });
  const released = new Promise((resolve) => {
    release = resolve;
  });

  try {
    const holder = observer.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}::uuid::text, 0))`;
        await change(tx);
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
        markReady(pid);
        await released;
      },
      { timeout: 10000 + holdMs },
    );
    const holderPid = await Promise.race([ready, holder]);

    let pending;
    let waitedForLock = false;
    let tokenIdsAtCommit;
    try {
      let settled = false;
      pending = Promise.resolve(operation()).finally(() => {
        settled = true;
      });
      // Longer than WAIT_OPTIONS: a first login also builds a bcrypt dummy hash.
      await vi
        .waitFor(
          async () => {
            const [row] = await observer.$queryRaw`
              SELECT count(*)::int AS count FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event = 'advisory'
                AND ${holderPid}::int = ANY(pg_blocking_pids(pid))`;
            waitedForLock = row.count > 0;
            expect(settled || waitedForLock).toBe(true);
          },
          { timeout: 4000, interval: 10 },
        )
        .catch(() => {});
      const tokens = await observer.refreshToken.findMany({
        where: { userId },
        select: { id: true },
      });
      tokenIdsAtCommit = tokens.map((token) => token.id);
      if (holdMs > 0) await new Promise((resolve) => setTimeout(resolve, holdMs));
    } finally {
      release();
      await holder;
    }

    return { result: await pending, waitedForLock, tokenIdsAtCommit };
  } finally {
    await observer.$disconnect();
  }
}

/**
 * Holds row locks on the given users, starts each operation in order while the
 * locks are held, then releases them. Writes to those rows stall until release;
 * plain reads (such as authentication) do not.
 *
 * An operation that neither blocks on a database lock nor settles is not treated
 * as a failure: the caller's assertions on the final state decide.
 *
 * @param {string[]} userIds
 * @param {Array<() => PromiseLike<any>>} operations
 * @returns {Promise<any[]>} results in the order of the operations
 */
export async function startBehindUserLocks(userIds, operations) {
  // Separate connection pool, so holding a lock cannot starve the code under test.
  const observer = new PrismaClient();

  async function lockWaiters() {
    const [row] = await observer.$queryRaw`
      SELECT count(*)::int AS count FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row.count;
  }

  let markLocked;
  let release;
  const locked = new Promise((resolve) => {
    markLocked = resolve;
  });
  const released = new Promise((resolve) => {
    release = resolve;
  });

  try {
    const holder = observer.$transaction(
      async (tx) => {
        for (const id of userIds) {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
        }
        markLocked();
        await released;
      },
      { timeout: 10000 },
    );
    await Promise.race([locked, holder]);

    const pending = [];
    try {
      for (const [index, operation] of operations.entries()) {
        let settled = false;
        pending.push(
          Promise.resolve(operation()).finally(() => {
            settled = true;
          }),
        );
        await vi
          .waitFor(async () => {
            expect(settled || (await lockWaiters()) >= index + 1).toBe(true);
          }, WAIT_OPTIONS)
          .catch(() => {});
      }
    } finally {
      release();
      await holder;
    }

    return await Promise.all(pending);
  } finally {
    await observer.$disconnect();
  }
}
