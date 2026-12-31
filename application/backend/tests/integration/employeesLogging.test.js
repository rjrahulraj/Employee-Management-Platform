import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { resetDb } from '../helpers/db.js';
import { CSRF_HEADER } from '../helpers/auth.js';
import { createAdminSession } from '../helpers/usersApi.js';
import { createDepartment } from '../helpers/departmentsApi.js';
import { EMPLOYEES_URL, employeesClient, newEmployeeBody } from '../helpers/employeesApi.js';

/**
 * Employee email addresses and phone numbers must not reach the logs (no
 * unnecessary PII in logs). Keeps the real logger and only redirects pino's
 * output, as usersLogging.test.js does.
 */
const hoisted = vi.hoisted(() => ({ lines: [] }));

vi.mock('pino', async () => {
  const actual = await vi.importActual('pino');
  const { Writable } = await import('stream');
  const stream = new Writable({
    write(chunk, _enc, done) {
      hoisted.lines.push(chunk.toString());
      done();
    },
  });
  return {
    ...actual,
    // Tests run with LOG_LEVEL=silent; force everything to be captured.
    default: (options) => actual.default({ ...options, level: 'trace' }, stream),
  };
});

const { createApp } = await import('../../src/app.js');

describe('employee management logging never records email or phone', () => {
  let api;
  let admin;
  let client;
  let department;

  beforeEach(async () => {
    await resetDb();
    api = request(createApp());
    admin = await createAdminSession();
    client = employeesClient(api, admin);
    department = await createDepartment();
    hoisted.lines.length = 0;
  });

  it('across successful and rejected requests', async () => {
    // The "needle" markers also catch a partly redacted or re-cased value.
    const email = 'needle-first@needle-domain.example';
    const changedEmail = 'needle-second@needle-domain.example';
    const phone = '+999000111222333';
    const changedPhone = '+888000111222333';
    const input = newEmployeeBody(department.id, { email, phone });

    const created = await client.create(input);
    expect(created.status).toBe(201);
    const { id } = created.body.data;

    // Invalid, duplicate and unparsable requests.
    expect((await client.create({ ...input, firstName: '' })).status).toBe(400);
    expect((await client.create({ ...input, employeeCode: 'OTHER-1' })).status).toBe(409);
    const malformed = await api
      .post(EMPLOYEES_URL)
      .set(CSRF_HEADER)
      .set('Cookie', admin.header)
      .set('Content-Type', 'application/json')
      .send(`{"email": "${email}", "phone": "${phone}",`);
    expect(malformed.status).toBe(400);

    expect((await client.list()).status).toBe(200);
    expect((await client.get(id)).status).toBe(200);
    expect((await client.update(id, { email: changedEmail, phone: changedPhone })).status).toBe(
      200,
    );
    expect((await client.setStatus(id, { isActive: false })).status).toBe(200);

    await vi.waitFor(() => {
      const completed = hoisted.lines.filter((line) => line.includes('"responseTime"'));
      expect(completed.length).toBeGreaterThanOrEqual(8);
    });
    const logs = hoisted.lines.join('').toLowerCase();

    for (const value of [
      'needle-first',
      'needle-second',
      'needle-domain',
      '999000111222333',
      '888000111222333',
    ]) {
      expect(logs.includes(value), `"${value}" was logged`).toBe(false);
    }
  });
});
