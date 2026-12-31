import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { expectError } from '../helpers/authApi.js';
import {
  usersClient,
  createAdminSession,
  newUserBody,
  findUser,
  uniqueEmail,
} from '../helpers/usersApi.js';
import { withHeldTransaction, track, waitForBlockedBy } from '../helpers/departmentsApi.js';
import { event, expectAuditEvents } from '../helpers/auditApi.js';
import { createApp } from '../../src/app.js';

/**
 * A user creation racing an email change of the administrator who is creating:
 * AC1, AC8. The create inserts email X and then an audit row that references its
 * actor B; the other request moves B to email X. Unordered, each waits for the
 * other and the database kills one of them.
 */
describe('creating a user while the creator’s email changes to the same address', () => {
  let api;
  let admin;
  let users;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    users = usersClient(api, admin);
  });

  /**
   * Holds the create between its users insert and its audit insert, queues the
   * email change behind it, then lets both run. pg_blocking_pids covers row,
   * transaction and advisory lock waits alike, so it does not matter where the
   * email change queues.
   */
  function createThenChangeEmail(create, changeEmail) {
    return withHeldTransaction(
      (tx) => tx.$executeRawUnsafe('LOCK TABLE audit_logs IN SHARE MODE'),
      async ({ observer, holderPid, commit }) => {
        const creating = track(create);
        const createPid = await waitForBlockedBy(observer, holderPid, creating);
        const changing = track(changeEmail);
        const changePid = await waitForBlockedBy(observer, createPid ?? holderPid, changing);
        await commit();
        return {
          created: await creating.promise,
          changed: await changing.promise,
          createPid,
          changePid,
        };
      },
    );
  }

  it.each([
    [
      'AL-170',
      'another administrator changes it',
      async () => usersClient(api, await createAdminSession()),
    ],
    ['AL-171', 'the only administrator changes their own', async () => users],
  ])('%s creates the user and refuses the change when %s (AC8)', async (_id, _label, changer) => {
    const changingClient = await changer();
    const email = uniqueEmail('contested');

    const outcome = await createThenChangeEmail(
      () => users.create(newUserBody({ email })),
      () => changingClient.update(admin.user.id, { email }),
    );

    expect(outcome.createPid, 'the create never stalled at its audit insert').not.toBeNull();
    expect(outcome.changePid, 'the email change did not queue behind the create').not.toBeNull();
    expect(outcome.created.status, JSON.stringify(outcome.created.body)).toBe(201);
    expectError(outcome.changed, 409, 'CONFLICT');
    await expectAuditEvents([
      event('USER_CREATED', { actorId: admin.user.id, entityId: outcome.created.body.data.id }),
    ]);
    expect((await findUser(admin.user.id)).email).toBe(admin.user.email);
  });
});
