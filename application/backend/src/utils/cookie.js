import config from '../config/index.js';

/**
 * Cookie helpers for the access and refresh tokens (Feature 03).
 *
 * Both cookies are HttpOnly and never readable by JavaScript. Secure and
 * SameSite come from config so behaviour matches the environment. The
 * access cookie is scoped to the whole API (`/`); the refresh cookie is
 * scoped to `/api/v1/auth` so it is only ever sent to the refresh/logout
 * endpoints. Neither cookie sets a Domain attribute.
 */

const REFRESH_COOKIE_PATH = '/api/v1/auth';
const ACCESS_COOKIE_PATH = '/';

/** Parses a "<n>s|m|h" duration string (shape shared with config validation) into milliseconds. */
function durationStringToMs(value) {
  const match = /^(\d+)([smh])$/.exec(value);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : 60 * 60 * 1000;
  return amount * multiplier;
}

function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: config.COOKIE_SAME_SITE,
  };
}

/**
 * Sets both the access and refresh auth cookies on the response.
 * @param {import('express').Response} res
 * @param {{ accessToken: string, refreshToken: string, refreshExpiresAt?: Date }} tokens
 */
export function setAuthCookies(res, { accessToken, refreshToken, refreshExpiresAt }) {
  res.cookie(config.ACCESS_COOKIE_NAME, accessToken, {
    ...baseCookieOptions(),
    path: ACCESS_COOKIE_PATH,
    maxAge: durationStringToMs(config.ACCESS_TOKEN_TTL),
  });

  const refreshMaxAge = refreshExpiresAt
    ? refreshExpiresAt.getTime() - Date.now()
    : config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

  res.cookie(config.REFRESH_COOKIE_NAME, refreshToken, {
    ...baseCookieOptions(),
    path: REFRESH_COOKIE_PATH,
    maxAge: refreshMaxAge,
  });
}

/**
 * Clears both auth cookies using attributes identical to those used when
 * setting them (name, path, httpOnly, secure, sameSite), as browsers only
 * clear a cookie when the attributes match.
 * @param {import('express').Response} res
 */
export function clearAuthCookies(res) {
  res.clearCookie(config.ACCESS_COOKIE_NAME, {
    ...baseCookieOptions(),
    path: ACCESS_COOKIE_PATH,
  });
  res.clearCookie(config.REFRESH_COOKIE_NAME, {
    ...baseCookieOptions(),
    path: REFRESH_COOKIE_PATH,
  });
}
