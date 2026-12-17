import { describe, it, expect, vi } from 'vitest';
import { sendSuccess, sendError } from '../../src/utils/response.js';

/**
 * Builds a mock Express response object with a chained status().json() interface.
 * Returns the last value passed to json() for assertion.
 */
function buildMockRes() {
  const res = {};
  res.json = vi.fn().mockReturnThis();
  res.status = vi.fn().mockReturnValue(res);
  return res;
}

describe('sendSuccess', () => {
  it('returns HTTP 200 by default', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'OK', data: null });

    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('uses a custom statusCode when provided', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'Created', data: { id: 1 }, statusCode: 201 });

    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('sets success:true in the response body', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'OK', data: null });

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });

  it('includes message and data in the response body', () => {
    const res = buildMockRes();
    const data = { id: 42, name: 'Alice' };

    sendSuccess(res, { message: 'Found', data });

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: 'Found',
      data,
    });
  });

  it('defaults data to null when not provided', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'Done' });

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: null }));
  });

  it('includes meta in the body when meta is provided', () => {
    const res = buildMockRes();
    const meta = { page: 1, limit: 20, total: 100, totalPages: 5 };

    sendSuccess(res, { message: 'List', data: [], meta });

    const body = res.json.mock.calls[0][0];
    expect(body.meta).toEqual(meta);
  });

  it('omits meta from the body when meta is not provided', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'Item', data: { id: 1 } });

    const body = res.json.mock.calls[0][0];
    expect(body).not.toHaveProperty('meta');
  });

  it('omits meta from the body when meta is undefined', () => {
    const res = buildMockRes();

    sendSuccess(res, { message: 'Item', data: { id: 1 }, meta: undefined });

    const body = res.json.mock.calls[0][0];
    expect(body).not.toHaveProperty('meta');
  });
});

describe('sendError', () => {
  it('returns the specified HTTP status code', () => {
    const res = buildMockRes();

    sendError(res, { status: 404, message: 'Not found', code: 'NOT_FOUND' });

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('sets success:false in the response body', () => {
    const res = buildMockRes();

    sendError(res, { status: 400, message: 'Bad request', code: 'VALIDATION_ERROR' });

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
  });

  it('includes message and error.code in the response body', () => {
    const res = buildMockRes();

    sendError(res, { status: 400, message: 'Validation failed', code: 'VALIDATION_ERROR' });

    const body = res.json.mock.calls[0][0];
    expect(body.message).toBe('Validation failed');
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('includes details in error when details is provided', () => {
    const res = buildMockRes();
    const details = [{ field: 'body.email', message: 'Invalid email' }];

    sendError(res, {
      status: 400,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details,
    });

    const body = res.json.mock.calls[0][0];
    expect(body.error.details).toEqual(details);
  });

  it('omits details from error when details is not provided', () => {
    const res = buildMockRes();

    sendError(res, { status: 404, message: 'Not found', code: 'NOT_FOUND' });

    const body = res.json.mock.calls[0][0];
    expect(body.error).not.toHaveProperty('details');
  });

  it('omits details from error when details is null', () => {
    const res = buildMockRes();

    sendError(res, { status: 404, message: 'Not found', code: 'NOT_FOUND', details: null });

    const body = res.json.mock.calls[0][0];
    expect(body.error).not.toHaveProperty('details');
  });

  it('includes requestId in error when requestId is provided', () => {
    const res = buildMockRes();

    sendError(res, {
      status: 500,
      message: 'Error',
      code: 'INTERNAL_ERROR',
      requestId: 'abc-123',
    });

    const body = res.json.mock.calls[0][0];
    expect(body.error.requestId).toBe('abc-123');
  });

  it('omits requestId from error when requestId is not provided', () => {
    const res = buildMockRes();

    sendError(res, { status: 500, message: 'Error', code: 'INTERNAL_ERROR' });

    const body = res.json.mock.calls[0][0];
    expect(body.error).not.toHaveProperty('requestId');
  });
});
