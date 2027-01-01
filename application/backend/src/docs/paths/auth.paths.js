import { ACCESS, errorResponse, operation, ref, success } from '../helpers.js';

const rateLimited = {
  429: errorResponse('`RATE_LIMIT_EXCEEDED`: too many requests from this client address', [
    'Retry-After',
    'RateLimit',
    'RateLimit-Policy',
  ]),
};

const setsCookies = ['Set-Cookie'];

export const authPaths = {
  '/api/v1/auth/login': {
    post: operation({
      tag: 'Authentication',
      summary: 'Log in',
      description:
        'Sets the access and refresh cookies. Tokens never appear in a response body. ' +
        'Rate limited per client address.',
      access: ACCESS.PUBLIC,
      unsafe: true,
      body: ref('LoginRequest'),
      responses: {
        ...success(ref('LoginResult'), { description: 'Logged in', headers: setsCookies }),
        ...rateLimited,
      },
      errors: {
        400: '`VALIDATION_ERROR`: invalid input or unreadable body',
        401: '`INVALID_CREDENTIALS`: wrong email or password, or inactive account',
      },
    }),
  },
  '/api/v1/auth/refresh': {
    post: operation({
      tag: 'Authentication',
      summary: 'Renew the session',
      description:
        'Sets a new access cookie and replaces the refresh cookie, which can be used once. ' +
        'Presenting an already used refresh token ends that whole session. The session still ' +
        'expires at the time fixed at login. Rate limited per client address.',
      access: ACCESS.REFRESH_COOKIE,
      unsafe: true,
      responses: {
        ...success({ type: 'null' }, { description: 'Renewed', headers: setsCookies }),
        ...rateLimited,
      },
      errors: {
        401: '`UNAUTHENTICATED`: missing, invalid, expired, used or revoked refresh cookie',
      },
    }),
  },
  '/api/v1/auth/logout': {
    post: operation({
      tag: 'Authentication',
      summary: 'Log out',
      description:
        'Revokes the session of the refresh cookie, if any, and clears both cookies. Succeeds ' +
        'without a valid cookie. An access token already issued stays valid until it expires.',
      access: ACCESS.PUBLIC,
      unsafe: true,
      responses: success({ type: 'null' }, { description: 'Logged out', headers: setsCookies }),
    }),
  },
  '/api/v1/auth/me': {
    get: operation({
      tag: 'Authentication',
      summary: 'Current user',
      access: ACCESS.SIGNED_IN,
      responses: success(ref('AuthUser'), { description: 'The signed-in user' }),
    }),
  },
};
