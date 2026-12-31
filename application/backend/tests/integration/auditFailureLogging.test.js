import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { createUser } from '../helpers/auth.js';
import { PASSWORD, sha256, login, logout, refresh, refreshCookie } from '../helpers/authApi.js';
import { usersClient, createAdminSession, seedSessions } from '../helpers/usersApi.js';
import {
  breakAuditPersistence,
  repairAuditPersistence,
  expectSafeServerError,
} from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/**
 * What is logged when an audit record cannot be written: AC4, AC9. The line has
 * to identify the lost event, and nothing sensitive may come with it.
 */
const hoisted = vi.hoisted(() => ({ logs: [] }));

vi.mock('../../src/utils/logger.js', async () => {
  const { createTestLogger } = await import('../helpers/logCapture.js');
  const { logger, logs } = createTestLogger();
  hoisted.logs = logs;
  return { default: logger };
});

const WRONG_PASSWORD = 'Synthetic-Wrong-Pass-1!';

let api;

beforeEach(async () => {
  await repairAuditPersistence();
  await resetDb();
  api = request(createApp());
  hoisted.logs.length = 0;
});

afterEach(async () => {
  await repairAuditPersistence();
});

/** The error line of the failure; request-completion lines carry responseTime. */
function failureLine() {
  const lines = hoisted.logs.filter(
    (entry) => entry.level >= 50 && entry.responseTime === undefined,
  );
  expect(lines).toHaveLength(1);
  return lines[0];
}

/**
 * @param {object} res - the 500 response
 * @param {object} identifiers - the fields that must identify the lost event
 * @param {string[]} secrets - values the line must not contain
 */
function expectFailureLog(res, identifiers, secrets) {
  expectSafeServerError(res);
  const line = failureLine();
  expect(line).toMatchObject({
    requestId: res.body.error.requestId,
    entityType: 'USER',
    errorName: expect.stringMatching(/^PrismaClient\w+Error$/),
    ...identifiers,
  });

  const text = JSON.stringify(line);
  for (const secret of secrets) {
    expect(secret, 'a fixture value is missing').toBeTruthy();
    expect(text).not.toContain(secret);
  }
  // Neither the event's metadata, nor the error object or its raw message.
  expect(line.metadata).toBeUndefined();
  expect(line.err).toBeUndefined();
  expect(text).not.toMatch(
    /changedFields|"from":|"to":|synthetic audit failure|invocation|Unique constraint/i,
  );
  expect(JSON.stringify(hoisted.logs)).not.toContain('synthetic audit failure');
}

async function signedIn() {
  const user = await createUser();
  const [session] = await seedSessions(user.id, 1);
  const secrets = [user.email, user.passwordHash, session.rawToken, sha256(session.rawToken)];
  return { user, session, secrets };
}

it('AL-175 identifies a lost LOGOUT record (AC9)', async () => {
  const { user, session, secrets } = await signedIn();
  await breakAuditPersistence();

  const res = await logout(api, session.rawToken);

  expectFailureLog(
    res,
    { action: 'LOGOUT', actorId: user.id, entityId: user.id, outcome: 'SUCCESS' },
    secrets,
  );
});

it('AL-176 identifies a lost REFRESH_TOKEN_REUSE record, with a null actor (AC9)', async () => {
  const { user, session, secrets } = await signedIn();
  const rotated = await refresh(api, session.rawToken);
  const successor = refreshCookie(rotated).value;
  await breakAuditPersistence();
  hoisted.logs.length = 0;

  const res = await refresh(api, session.rawToken);

  expectFailureLog(
    res,
    { action: 'REFRESH_TOKEN_REUSE', actorId: null, entityId: user.id, outcome: 'FAILURE' },
    [...secrets, successor, sha256(successor)],
  );
});

it('AL-177 identifies a lost LOGIN_FAILED record without the credentials (AC4, AC9)', async () => {
  const user = await createUser();
  await breakAuditPersistence();

  const res = await login(api, user.email, WRONG_PASSWORD);

  expectFailureLog(
    res,
    { action: 'LOGIN_FAILED', actorId: null, entityId: null, outcome: 'FAILURE' },
    [user.email, user.passwordHash, WRONG_PASSWORD],
  );
});

it('AL-178 identifies a lost LOGIN_SUCCESS record without the credentials (AC4, AC9)', async () => {
  const user = await createUser();
  await breakAuditPersistence();

  const res = await login(api, user.email);

  expectFailureLog(
    res,
    { action: 'LOGIN_SUCCESS', actorId: user.id, entityId: user.id, outcome: 'SUCCESS' },
    [user.email, user.passwordHash, PASSWORD],
  );
});

it('AL-179 identifies a lost business record without its metadata (AC4, AC9)', async () => {
  const admin = await createAdminSession();
  const target = await createUser();
  await breakAuditPersistence('USER_ROLE_UPDATED');

  const res = await usersClient(api, admin).update(target.id, { role: 'ADMIN' });

  expectFailureLog(
    res,
    {
      action: 'USER_ROLE_UPDATED',
      actorId: admin.user.id,
      entityId: target.id,
      outcome: 'SUCCESS',
    },
    [admin.user.email, admin.accessToken, admin.refreshToken, target.email, target.passwordHash],
  );
});

it('AL-180 includes the error code when the database error has one (AC9)', async () => {
  const { user, session, secrets } = await signedIn();
  // 23505 reaches the application as Prisma error P2002.
  await breakAuditPersistence('LOGOUT', { sqlState: '23505' });

  const res = await logout(api, session.rawToken);

  expectFailureLog(
    res,
    {
      action: 'LOGOUT',
      actorId: user.id,
      entityId: user.id,
      outcome: 'SUCCESS',
      errorCode: 'P2002',
    },
    secrets,
  );
});
