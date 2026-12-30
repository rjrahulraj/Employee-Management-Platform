import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { CSRF_HEADER } from '../helpers/auth.js';
import { expectError } from '../helpers/authApi.js';
import { createApp } from '../../src/app.js';

/**
 * Regression tests: request bodies the JSON parser refuses must produce a safe
 * client error, never a 500. Exercised through the login endpoint.
 */
describe('unreadable request bodies', () => {
  const BODY = JSON.stringify({ email: 'user@example.com', password: 'Synthetic-Test-Pass-1!' });
  let api;

  beforeEach(() => {
    api = request(createApp());
  });

  it.each([
    {
      label: 'an unsupported charset',
      headers: { 'Content-Type': 'application/json; charset=latin1' },
      body: BODY,
      status: 415,
      leaked: ['latin1'],
    },
    {
      label: 'an unsupported Content-Encoding',
      headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'compress' },
      body: BODY,
      status: 415,
      leaked: ['unsupported content encoding "compress"', '"compress"'],
    },
    {
      label: 'an invalid gzip body',
      headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
      body: 'this is not gzip data',
      status: 400,
      leaked: ['incorrect header check', 'z_data_error'],
    },
  ])('answers $label with $status VALIDATION_ERROR', async ({ headers, body, status, leaked }) => {
    const res = await api
      .post('/api/v1/auth/login')
      .set({ ...CSRF_HEADER, ...headers })
      .send(body);

    expectError(res, status, 'VALIDATION_ERROR');
    expect(res.body.message).not.toBe('');
    const serialized = JSON.stringify(res.body).toLowerCase().replaceAll('\\"', '"');
    for (const fragment of leaked) {
      expect(serialized).not.toContain(fragment);
    }
    expect(res.body.error.stack).toBeUndefined();
  });
});
