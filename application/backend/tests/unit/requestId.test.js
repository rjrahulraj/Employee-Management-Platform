import { describe, it, expect, vi } from 'vitest';
import { requestId } from '../../src/middleware/requestId.js';

/** UUID v4 pattern used to validate generated IDs. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Builds mock Express req/res/next objects.
 * @param {string|undefined} inboundId - value to set in x-request-id header
 */
function buildMocks(inboundId) {
  const req = { headers: {} };
  if (inboundId !== undefined) {
    req.headers['x-request-id'] = inboundId;
  }
  const res = { setHeader: vi.fn() };
  const next = vi.fn();
  return { req, res, next };
}

describe('requestId middleware', () => {
  describe('when no inbound X-Request-Id header is present', () => {
    it('generates a new UUID and assigns it to req.requestId', () => {
      const { req, res, next } = buildMocks();

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
    });

    it('echoes the generated ID in the X-Request-Id response header', () => {
      const { req, res, next } = buildMocks();

      requestId(req, res, next);

      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', req.requestId);
    });

    it('calls next()', () => {
      const { req, res, next } = buildMocks();

      requestId(req, res, next);

      expect(next).toHaveBeenCalledOnce();
    });
  });

  describe('when a valid inbound X-Request-Id is present', () => {
    it('echoes a valid UUID unchanged', () => {
      const id = '550e8400-e29b-41d4-a716-446655440000';
      const { req, res, next } = buildMocks(id);

      requestId(req, res, next);

      expect(req.requestId).toBe(id);
      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', id);
    });

    it('echoes a valid 8-character alphanumeric ID unchanged', () => {
      const id = 'abcd1234';
      const { req, res, next } = buildMocks(id);

      requestId(req, res, next);

      expect(req.requestId).toBe(id);
    });

    it('echoes a valid 64-character ID unchanged', () => {
      const id = 'a'.repeat(64);
      const { req, res, next } = buildMocks(id);

      requestId(req, res, next);

      expect(req.requestId).toBe(id);
    });

    it('echoes a valid ID containing dashes unchanged', () => {
      const id = 'req-id-12345678';
      const { req, res, next } = buildMocks(id);

      requestId(req, res, next);

      expect(req.requestId).toBe(id);
    });
  });

  describe('when an invalid inbound X-Request-Id is present', () => {
    it('replaces a too-short ID (fewer than 8 chars) with a new UUID', () => {
      const { req, res, next } = buildMocks('short');

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
      expect(req.requestId).not.toBe('short');
    });

    it('replaces a too-long ID (more than 64 chars) with a new UUID', () => {
      const id = 'a'.repeat(65);
      const { req, res, next } = buildMocks(id);

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
      expect(req.requestId).not.toBe(id);
    });

    it('replaces an ID with spaces with a new UUID', () => {
      const { req, res, next } = buildMocks('has spaces here!!');

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
    });

    it('replaces an ID with angle brackets with a new UUID', () => {
      const { req, res, next } = buildMocks('<script>alert(1)</script>');

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
    });

    it('replaces an ID with null bytes with a new UUID', () => {
      const { req, res, next } = buildMocks('valid123\x00inject');

      requestId(req, res, next);

      expect(req.requestId).toMatch(UUID_RE);
    });

    it('echoes the generated replacement ID in the response header', () => {
      const { req, res, next } = buildMocks('bad!');

      requestId(req, res, next);

      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', req.requestId);
    });
  });

  describe('response header', () => {
    it('always calls res.setHeader with X-Request-Id', () => {
      const { req, res, next } = buildMocks();

      requestId(req, res, next);

      expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', expect.any(String));
    });
  });
});
