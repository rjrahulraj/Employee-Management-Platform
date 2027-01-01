import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import request from 'supertest';
import { SignJWT } from 'jose';
import { Prisma } from '@prisma/client';
import { accessCookieHeader, createTestApp } from '../helpers/auth.js';
import { signAccessToken } from '../../src/utils/token.js';
import prisma from '../../src/config/prisma.js';
import logger from '../../src/utils/logger.js';
import config from '../../src/config/index.js';

/**
 * A database failure while loading the signed-in user is a server fault, not an
 * expired session: it must surface as 503/500 and leave a trace in the logs.
 * Token and user problems keep the identical 401 of spec 03 (AC13).
 */

const USER_ID = '00000000-0000-4000-8000-000000000000';
const NEEDLE = 'needle-db-host.internal';

const api = request(createTestApp({ withAuth: true }));

async function whoami(token) {
  return api.get('/api/v1/whoami').set('Cookie', accessCookieHeader(token));
}

describe('authenticate when the user lookup fails', () => {
  let cookieToken;

  beforeAll(async () => {
    cookieToken = await signAccessToken({ sub: USER_ID });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 503 and logs it when the database is unreachable', async () => {
    const error = new Prisma.PrismaClientInitializationError(
      `Can't reach database server at ${NEEDLE}`,
      '5.22.0',
      'P1001',
    );
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValue(error);
    const log = vi.spyOn(logger, 'error');

    const res = await whoami(cookieToken);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain(NEEDLE);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ errorName: 'PrismaClientInitializationError', errorCode: 'P1001' }),
      expect.any(String),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(NEEDLE);
  });

  it('returns a generic 500 and logs it for an unmapped database error', async () => {
    const error = new Prisma.PrismaClientKnownRequestError(`Pool timeout on ${NEEDLE}`, {
      code: 'P2024',
      clientVersion: '5.22.0',
    });
    vi.spyOn(prisma.user, 'findUnique').mockRejectedValue(error);
    const log = vi.spyOn(logger, 'error');

    const res = await whoami(cookieToken);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toContain(NEEDLE);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: 'P2024' }),
      expect.any(String),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(NEEDLE);
  });

  // Validly signed, but no such user can exist: still a bad token, not a server fault.
  it.each([
    ['a non-UUID subject', (jwt) => jwt.setSubject('someone-else')],
    ['no subject', (jwt) => jwt],
  ])('returns the standard 401 without querying for a token with %s', async (_name, build) => {
    const token = await build(new SignJWT({}).setProtectedHeader({ alg: 'HS256' }))
      .setIssuer(config.JWT_ISSUER)
      .setAudience(config.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(config.JWT_ACCESS_SECRET));
    const query = vi.spyOn(prisma.user, 'findUnique');

    const res = await whoami(token);

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Authentication required');
    expect(query).not.toHaveBeenCalled();
  });
});
