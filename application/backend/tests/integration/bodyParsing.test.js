import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { requestId } from '../../src/middleware/requestId.js';
import { notFound } from '../../src/middleware/notFound.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import config from '../../src/config/index.js';

/**
 * Local test-only Express app for body-parsing tests (AC6).
 * A test route echoes the parsed body. No production code is modified.
 */
const app = express();
app.use(requestId);
app.use(express.json({ limit: config.BODY_LIMIT }));
app.post('/test', (req, res) => res.json({ received: req.body }));
app.use(notFound);
app.use(errorHandler);

const api = request(app);

describe('body parsing (AC6)', () => {
  describe('valid JSON body', () => {
    it('returns 200 and echoes the parsed body', async () => {
      const payload = { name: 'Alice', age: 30 };
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify(payload));

      expect(res.status).toBe(200);
      expect(res.body.received).toEqual(payload);
    });

    it('handles an empty JSON object body', async () => {
      const res = await api.post('/test').set('Content-Type', 'application/json').send('{}');

      expect(res.status).toBe(200);
      expect(res.body.received).toEqual({});
    });
  });

  describe('malformed JSON body', () => {
    it('returns 400 for malformed JSON', async () => {
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send('{ bad json }');

      expect(res.status).toBe(400);
    });

    it('returns VALIDATION_ERROR code for malformed JSON', async () => {
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send('{ bad json }');

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns a message containing "Invalid JSON"', async () => {
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send('{ bad json }');

      expect(res.body.message).toContain('Invalid JSON');
    });

    it('returns success:false for malformed JSON', async () => {
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send('{ bad json }');

      expect(res.body.success).toBe(false);
    });

    it('includes X-Request-Id header in the error response', async () => {
      const res = await api
        .post('/test')
        .set('Content-Type', 'application/json')
        .send('{ bad json }');

      expect(res.headers['x-request-id']).toBeDefined();
    });
  });

  describe('body exceeding size limit', () => {
    it('returns 413 for a body exceeding BODY_LIMIT (100kb)', async () => {
      // Generate a JSON body just over 100kb
      const largeString = 'x'.repeat(101 * 1024);
      const payload = JSON.stringify({ data: largeString });

      const res = await api.post('/test').set('Content-Type', 'application/json').send(payload);

      expect(res.status).toBe(413);
    });

    it('returns PAYLOAD_TOO_LARGE code for an oversized body', async () => {
      const largeString = 'x'.repeat(101 * 1024);
      const payload = JSON.stringify({ data: largeString });

      const res = await api.post('/test').set('Content-Type', 'application/json').send(payload);

      expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('returns success:false for an oversized body', async () => {
      const largeString = 'x'.repeat(101 * 1024);
      const payload = JSON.stringify({ data: largeString });

      const res = await api.post('/test').set('Content-Type', 'application/json').send(payload);

      expect(res.body.success).toBe(false);
    });
  });
});
