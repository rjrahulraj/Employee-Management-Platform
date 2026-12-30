import * as authService from '../services/auth.service.js';
import { setAuthCookies, clearAuthCookies } from '../utils/cookie.js';
import { sendSuccess } from '../utils/response.js';
import config from '../config/index.js';

// cookie-parser turns "j:"-prefixed values into objects; only a string can be a token.
function readRefreshCookie(req) {
  const value = req.cookies?.[config.REFRESH_COOKIE_NAME];
  return typeof value === 'string' ? value : undefined;
}

/** POST /api/v1/auth/login */
export async function login(req, res) {
  const { user, tokens } = await authService.login(req.body);
  setAuthCookies(res, tokens);
  sendSuccess(res, { message: 'Login successful', data: { user } });
}

/** POST /api/v1/auth/refresh */
export async function refresh(req, res) {
  const tokens = await authService.refresh(readRefreshCookie(req));
  setAuthCookies(res, tokens);
  sendSuccess(res, { message: 'Token refreshed' });
}

/** POST /api/v1/auth/logout */
export async function logout(req, res) {
  // Cleared before revoking so the browser drops the cookies even if the
  // database call fails (the failure itself still surfaces as an error).
  clearAuthCookies(res);
  await authService.logout(readRefreshCookie(req));
  sendSuccess(res, { message: 'Logout successful' });
}

/** GET /api/v1/auth/me */
export function getMe(req, res) {
  // authenticate() has just loaded this user from the database.
  const { id, email, role } = req.user;
  sendSuccess(res, { message: 'User retrieved successfully', data: { id, email, role } });
}
