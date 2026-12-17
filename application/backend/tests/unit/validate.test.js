import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import { validate } from '../../src/middleware/validate.js';
import { AppError } from '../../src/utils/AppError.js';

/**
 * Calls the middleware returned by validate() with mock req/res/next.
 * Returns the values captured by next so tests can inspect what was passed.
 */
function runMiddleware(schemas, reqOverrides = {}) {
  const req = {
    body: {},
    params: {},
    query: {},
    ...reqOverrides,
  };
  const res = {};
  const next = vi.fn();

  const middleware = validate(schemas);
  middleware(req, res, next);

  return { req, res, next };
}

describe('validate middleware', () => {
  describe('body validation', () => {
    const bodySchema = z.object({
      name: z.string().min(1),
      age: z.number().int().positive(),
    });

    it('passes through when body is valid', () => {
      const { next } = runMiddleware({ body: bodySchema }, { body: { name: 'Alice', age: 30 } });

      expect(next).toHaveBeenCalledWith();
      expect(next).toHaveBeenCalledOnce();
    });

    it('updates req.body with the parsed (Zod-transformed) value', () => {
      const { req } = runMiddleware({ body: bodySchema }, { body: { name: 'Alice', age: 30 } });

      expect(req.body).toEqual({ name: 'Alice', age: 30 });
    });

    it('strips unknown fields from req.body', () => {
      const { req, next } = runMiddleware(
        { body: bodySchema },
        { body: { name: 'Alice', age: 30, extra: 'should-be-stripped' } },
      );

      expect(next).toHaveBeenCalledWith();
      expect(req.body).toEqual({ name: 'Alice', age: 30 });
      expect(req.body).not.toHaveProperty('extra');
    });

    it('calls next with AppError 400 VALIDATION_ERROR when a required field is missing', () => {
      const { next } = runMiddleware(
        { body: bodySchema },
        { body: { name: 'Alice' } }, // age is missing
      );

      expect(next).toHaveBeenCalledOnce();
      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.message).toBe('Validation failed');
    });

    it('includes field path and message in details when a field fails', () => {
      const { next } = runMiddleware(
        { body: bodySchema },
        { body: { name: 'Alice' } }, // age is missing
      );

      const err = next.mock.calls[0][0];
      expect(err.details).toBeInstanceOf(Array);
      expect(err.details.length).toBeGreaterThan(0);

      const ageDetail = err.details.find((d) => d.field === 'body.age');
      expect(ageDetail).toBeDefined();
      expect(ageDetail.message).toBeTruthy();
    });

    it('reports a details entry for an invalid type', () => {
      const { next } = runMiddleware(
        { body: bodySchema },
        { body: { name: 'Alice', age: 'not-a-number' } },
      );

      const err = next.mock.calls[0][0];
      expect(err.details.some((d) => d.field === 'body.age')).toBe(true);
    });
  });

  describe('params validation', () => {
    const paramsSchema = z.object({
      id: z.string().regex(/^\d+$/, 'Must be a numeric ID'),
    });

    it('passes through when params are valid', () => {
      const { next } = runMiddleware({ params: paramsSchema }, { params: { id: '42' } });

      expect(next).toHaveBeenCalledWith();
    });

    it('updates req.params with the parsed value', () => {
      const { req } = runMiddleware({ params: paramsSchema }, { params: { id: '42' } });

      expect(req.params).toEqual({ id: '42' });
    });

    it('calls next with AppError when params are invalid', () => {
      const { next } = runMiddleware({ params: paramsSchema }, { params: { id: 'not-a-number' } });

      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');

      const detail = err.details.find((d) => d.field === 'params.id');
      expect(detail).toBeDefined();
    });
  });

  describe('query validation', () => {
    const querySchema = z.object({
      page: z.coerce.number().int().positive().optional(),
    });

    it('passes through when query is valid', () => {
      const { next } = runMiddleware({ query: querySchema }, { query: { page: '1' } });

      expect(next).toHaveBeenCalledWith();
    });

    it('calls next with AppError 400 when query is invalid', () => {
      const { next } = runMiddleware({ query: querySchema }, { query: { page: '-5' } });

      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(AppError);
      expect(err.status).toBe(400);

      const detail = err.details.find((d) => d.field === 'query.page');
      expect(detail).toBeDefined();
    });
  });

  describe('combined body and query validation', () => {
    const bodySchema = z.object({ name: z.string().min(1) });
    const querySchema = z.object({ page: z.coerce.number().int().positive() });

    it('reports errors from both body and query together', () => {
      const { next } = runMiddleware(
        { body: bodySchema, query: querySchema },
        { body: {}, query: { page: 'abc' } }, // both invalid
      );

      const err = next.mock.calls[0][0];
      expect(err).toBeInstanceOf(AppError);
      expect(err.details.length).toBeGreaterThanOrEqual(2);

      const bodyDetail = err.details.find((d) => d.field.startsWith('body.'));
      const queryDetail = err.details.find((d) => d.field.startsWith('query.'));
      expect(bodyDetail).toBeDefined();
      expect(queryDetail).toBeDefined();
    });
  });

  describe('no schemas provided', () => {
    it('passes through without error when no schemas are given', () => {
      const { next } = runMiddleware({});

      expect(next).toHaveBeenCalledWith();
    });

    it('leaves req.body unchanged when no body schema is given', () => {
      const body = { foo: 'bar' };
      const { req } = runMiddleware({}, { body });

      expect(req.body).toEqual({ foo: 'bar' });
    });
  });
});
