# Test Cases: Feature 04 — Login and Logout

Source of truth: `.claude/specs/backend/04-login-logout.md`
Plan: `.claude/plans/backend/04-login-logout.md`

## Setup and execution

- PostgreSQL test database at the `DATABASE_URL` in `vitest.config.js` (name ends
  with `_test`), with migrations applied: `npm run db:test:setup` with that URL.
- From `application/backend`: `npm test`. No manual steps or live services.
- All data is synthetic; `resetDb()` runs before each database test.

## Files

| Key | File (under `application/backend/tests/`) |
|---|---|
| LOGIN | `integration/authLogin.test.js` |
| REFRESH | `integration/authRefresh.test.js` |
| LOGOUT | `integration/authLogout.test.js` |
| ME | `integration/authMe.test.js` |
| LIMIT | `integration/authRateLimit.test.js` |
| LOG | `integration/authEndpointsLogging.test.js` |
| PWD | `unit/password.test.js` |
| VAL | `unit/authValidator.test.js` |
| CFG | `unit/authRateLimitConfig.test.js` |
| RACE | `integration/refreshTokenRevocationRace.test.js` |
| BODY | `integration/authBodyErrors.test.js` |
| PROXY | `unit/config.test.js` |
| CORS | `integration/cors.test.js` |

Shared HTTP helpers: `helpers/authApi.js`.

## Login — `POST /api/v1/auth/login` (LOGIN)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| L-01 | Valid credentials, ADMIN and HR | 200, exact body with `data.user {id,email,role}`, no tokens | AC1, FR1 |
| L-02 | Access cookie | Valid JWT for the user; HttpOnly, SameSite, `Path=/`, Max-Age 900, no Domain, Secure per config | AC1, FR3 |
| L-03 | Refresh cookie | HttpOnly, SameSite, `Path=/api/v1/auth`, Max-Age 7 days, Secure per config | AC1, FR4 |
| L-04 | `COOKIE_SECURE=true`, `SameSite=lax` | Both cookies Secure and Lax | AC1, spec 7 |
| L-05 | Stored refresh token | Only the SHA-256 hash is persisted | AC1, spec 7 |
| L-06 | Two logins | Two independent token families | AC1, FR8 |
| L-07 | Email with whitespace and capitals | Normalized, 200 | AC1, spec 6 |
| L-08 | Extra `role`/`status` fields | Ignored; account unchanged | spec 8 |
| L-09 | Wrong password; unknown email | 401 `INVALID_CREDENTIALS`, no cookies or rows | AC2, FR2 |
| L-10 | Inactive account; deleted account | 401 `INVALID_CREDENTIALS`, no cookies or rows | AC3, FR2 |
| L-11 | Wrong password vs unknown email vs inactive | Identical bodies apart from `requestId` | AC2, AC3, spec 6 |
| L-12 | Missing, empty, wrong-type, over-length or malformed fields; array body | 400 `VALIDATION_ERROR`, no session | spec 8 |
| L-13 | No body, non-JSON content type, malformed JSON | 400 `VALIDATION_ERROR` | spec 8, 9 |
| L-14 | Validation error content | Names the field; password not echoed | spec 7, 8 |
| L-15 | Missing `X-Requested-With`; foreign Origin | 403 `FORBIDDEN`, no session | AC11, FR10 |
| L-16 | Configured Origin | 200 | AC11 |

## Refresh — `POST /api/v1/auth/refresh` (REFRESH)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| R-01 | Valid refresh cookie | 200, `data: null`, new access cookie, different refresh cookie with correct attributes | AC4, FR5, FR6 |
| R-02 | Rotation in the database | Old token revoked and linked; one active successor, same family, hash only | AC4, FR6 |
| R-03 | Family expiry | Successor and cookie Max-Age keep the absolute expiry | AC4, spec 03 |
| R-04 | Login, refresh twice, `/me` | All succeed | AC4, AC10, AC12 |
| R-05 | Missing, unknown, expired, revoked, reused, inactive user | 401 `UNAUTHENTICATED`, no tokens or rows created | AC5, spec 9 |
| R-06 | All R-05 bodies | Identical apart from `requestId` | spec 7 |
| R-07 | Token in body, query or `Authorization` | 401, token not consumed | spec 03 section 10 |
| R-08 | Reuse of a rotated token | Family revoked; successor rejected | AC5, AC6, FR7 |
| R-09 | Reuse with another active session | Other session unaffected | AC6 |
| R-10 | Deactivated between login and refresh | 401, family revoked | spec 9 |
| R-11 | Deleted user | 401 | spec 9 |
| R-12 | 2 and 5 concurrent requests | At most one 200; others 401; no active token left in the family | AC7 |
| R-13 | Missing header; foreign Origin | 403; nothing rotated or revoked | AC11, FR10 |
| R-14 | Rotated token from a foreign Origin | 403; family not revoked | AC11 |
| R-15 | Configured Origin | 200 | AC11 |

## Logout — `POST /api/v1/auth/logout` (LOGOUT)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| O-01 | Valid cookie | 200, both cookies cleared, family revoked | AC8, FR8 |
| O-02 | Refresh after logout | 401 | AC8, spec 9 |
| O-03 | Logout with an already-rotated token | Successor revoked too | AC8 |
| O-04 | Other sessions and users | Remain active | AC8 |
| O-05 | Deactivated user | 200, family revoked | AC8, spec 9 |
| O-06 | Invalid access token alongside refresh cookie | 200, family revoked | AC8 |
| O-07 | Old access token after logout | Still valid until expiry | spec 7 |
| O-08 | Clearing attributes (default; Secure + Lax) | Match those used when setting | AC8, spec 6 |
| O-09 | Missing, unknown, expired or revoked cookie | 200, cookies cleared | AC9, spec 9 |
| O-10 | Repeated logout | 200 every time | AC9, spec 9 |
| O-11 | Token only in the body | 200, token not revoked | spec 03 section 10 |
| O-12 | Missing header; foreign Origin | 403, nothing revoked or cleared | AC11, FR10 |

## Current user — `GET /api/v1/auth/me` (ME)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| M-01 | Valid access cookie, ADMIN and HR; cookie from login | 200, exactly `{id,email,role}` | AC10, FR9 |
| M-02 | Role changed after token issue | Current database value | AC10, spec 6 |
| M-03 | Missing, malformed, tampered, expired token | 401 `UNAUTHENTICATED` | AC10, spec 8 |
| M-04 | Inactive or deleted user | 401 `UNAUTHENTICATED` | AC10, spec 9 |
| M-05 | Refresh cookie only; `Authorization` header only | 401 `UNAUTHENTICATED` | AC10 |
| M-06 | All failure bodies | Identical apart from `requestId` | spec 7 |

## Rate limiting (LIMIT, CFG)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| T-01 | 11th login in a window | 429 `RATE_LIMIT_EXCEEDED`, standard format | AC11, FR11 |
| T-02 | Correct credentials once exhausted; successful logins | Counted and blocked; no session | AC11 |
| T-03 | 31st refresh | 429; token not rotated | AC11, FR11 |
| T-04 | Login vs refresh counters; separate app instances | Independent | FR11 |
| T-05 | Different client IPs behind a trusted proxy | Limited separately | FR11 |
| T-06 | Logout and `/me` | Not limited | FR11 |
| T-07 | Custom maxima and window | Applied | FR11 |
| T-08 | Default window | Still blocked at 14 minutes, reset after 15 | FR11 |
| T-09 | Config defaults and numeric overrides | 15 / 10 / 30 | FR11 |

## Logging, password and validator (LOG, PWD, VAL)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| G-01 | Login, refresh, `/me`, reuse, logout | No password, password hash, token or token hash in logs | spec 7, AC12 |
| G-02 | Failed, invalid and malformed requests | Same, including wrong password | spec 7, AC12 |
| P-01 | `verifyPassword` | True only for the matching password | FR1, AC2 |
| V-01 | `loginSchema` normalization and limits | Email trimmed, lowercased, max 254; password untouched, 1-128 | spec 8 |
| V-02 | `loginSchema` invalid input | Rejected with the failing field | spec 8 |

G-01 and G-02 use the real logger configuration and redirect only its output, so
response `Set-Cookie` headers are checked as well.

## Regression cases from review

Each race case (X-01 to X-03) runs as 30 attempts with start offsets of 0-11 ms,
and once with the interleaving forced by a database row lock.

| ID | Case (file) | Expected | Traces to |
|---|---|---|---|
| X-01 | Logout while the same token is being refreshed (RACE) | No active token in the family | AC8, FR8 |
| X-02 | Reuse of an old token while the current one is being refreshed (RACE) | No active token in the family | AC6, FR7 |
| X-03 | `revokeAllUserTokens` while a token is being refreshed (RACE) | No active token for the user | AC6, AC8, spec 03 FR3 |
| X-04 | `TRUST_PROXY` of `true`, `false` or a non-negative integer (PROXY) | Accepted | spec 01 |
| X-05 | `TRUST_PROXY` of `yes`, `loopback`, `-1`, `1.5` (PROXY) | Startup aborted | spec 01 |
| X-06 | `AUTH_RATE_LIMIT_WINDOW_MINUTES` of 1440 and 1441 (CFG) | 1440 accepted; 1441 aborts startup | FR11, review decision |
| X-07 | Preflight from a configured origin (CORS) | `X-Requested-With` allowed, with `Content-Type`, `Authorization`, `X-Request-Id` | spec 03 FR6 |
| X-08 | Unsupported charset or `Content-Encoding` (BODY) | 415 `VALIDATION_ERROR`, generic message | spec 8 |
| X-09 | Invalid gzip body (BODY) | 400 `VALIDATION_ERROR`, generic message | spec 8 |

## Acceptance-criteria coverage

| AC | Cases |
|---|---|
| AC1 | L-01 to L-07 |
| AC2 | L-09, L-11, P-01 |
| AC3 | L-10, L-11 |
| AC4 | R-01 to R-04 |
| AC5 | R-05, R-08 |
| AC6 | R-08, R-09, X-02, X-03 |
| AC7 | R-12 |
| AC8 | O-01 to O-08, X-01, X-03 |
| AC9 | O-09, O-10 |
| AC10 | M-01 to M-05 |
| AC11 | L-15, L-16, R-13 to R-15, O-12, T-01 to T-03 |
| AC12 | All of the above |

## Not covered

- Rate limiting of malformed-JSON or CSRF-rejected requests (middleware order is
  not specified).
- Invalid rate-limit environment values other than a window above 1440 (not
  specified).
- An empty `TRUST_PROXY` value (ambiguous: it may mean unset).
- Direct unit tests of the auth service and controller (no function contract is
  defined); they are exercised through the HTTP tests.
- Response timing differences between unknown-email and wrong-password logins
  (not specified).
