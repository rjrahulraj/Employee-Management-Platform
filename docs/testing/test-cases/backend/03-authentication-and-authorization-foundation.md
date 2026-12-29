# Test Cases: Feature 03 — Authentication and Authorization Foundation

Source of truth: `.claude/specs/backend/03-authentication-and-authorization-foundation.md`
Plan: `.claude/plans/backend/03-authentication-and-authorization-foundation.md`

Status: written test-first (red). None of the production code this feature
requires exists yet (auth config fields, `src/utils/token.js`,
`src/utils/cookie.js`, `src/services/refreshToken.service.js`,
`src/middleware/authenticate.js`, `authorizeRoles.js`, `csrfProtection.js`,
the `RefreshToken` Prisma model/migration, `jose` and `cookie-parser`
dependencies). These tests are expected to fail until that implementation
lands.

## AC1 — Auth config validation and defaults
File: `tests/unit/authConfig.test.js`
- Rejects missing / short / placeholder `JWT_ACCESS_SECRET`; never echoes the value in the error.
- Defaults and validates `JWT_ISSUER` / `JWT_AUDIENCE` (non-empty, with defaults).
- Validates `ACCESS_TOKEN_TTL` format and 1 min–1 h bounds (accepts `1m`, `60s`, `1h`; rejects `30s`, `2h`, `15`, `15x`).
- Validates `REFRESH_TOKEN_TTL_DAYS` integer 1–30 (accepts 1, 30; rejects 0, 31, non-numeric, non-integer); defaults to 7.
- Defaults `ACCESS_COOKIE_NAME` / `REFRESH_COOKIE_NAME`; accepts overrides.
- `COOKIE_SECURE` defaults true in production, false otherwise; explicit override respected.
- `COOKIE_SAME_SITE` defaults `strict`; accepts `lax`; rejects `none` and other invalid values.
- Extended config object remains frozen.

> Assumption flagged for the implementer: the exact literal placeholder
> string from `.env.example` is not fixed by the spec. The placeholder test
> uses a documented constant (`PLACEHOLDER_SECRET`) and must be reconciled
> with whatever literal the implementer puts in `.env.example`.

## AC2 — Access-token signing and verification
File: `tests/unit/token.test.js`
- Valid token verifies and returns `sub`.
- Signed token header uses `HS256`; payload contains exactly `sub, iat, exp, iss, aud` (no role/email/PII).
- Issuer/audience are taken from config.
- Rejects: tampered signature, wrong secret, expired, wrong issuer, wrong audience, `alg: none` (unsecured JWT), other algorithm (HS384), malformed string, empty string.

## AC3 — Refresh-token primitives
File: `tests/unit/token.test.js`
- `generateRefreshToken()` returns a base64url string decoding to exactly 32 bytes (256 bits); unique across 50 calls.
- `hashRefreshToken()` returns a deterministic 64-char lowercase hex SHA-256 digest; different inputs hash differently; never returns the raw value.

## AC4 — RefreshToken schema and migration
File: `tests/integration/refreshTokenSchema.test.js`
- Creates a row with expected defaults (`revokedAt`/`replacedById` null, `createdAt` set).
- Unique constraint on `tokenHash` (P2002 on duplicate).
- FK violation for an unknown `userId`.
- `onDelete: Restrict` — deleting a user with refresh tokens fails; succeeds with none.
- `onDelete: SetNull` on the `replacedById` self-relation — deleting the referenced successor nulls the parent's `replacedById`.
- Multiple rows can share one `familyId`.
- Indexes present on `userId`, `familyId`, `expiresAt` (checked via `pg_indexes`).
- `User.refreshTokens` relation is queryable.
- `resetDb()` truncates `refresh_tokens` (documents the required `tests/helpers/db.js` update).

## AC5 — `issueRefreshToken`
File: `tests/integration/refreshTokenService.test.js`
- New family + `expiresAt` = now + configured TTL (default 7 days) when no family/expiry given.
- Only the SHA-256 hash is persisted; the raw token never appears in any row.
- Accepts an explicit `familyId`/`expiresAt` (used internally by rotation).

## AC6 — Rotation success and inheritance
File: `tests/integration/refreshTokenService.test.js`
- Old token revoked; `replacedById` links to the new row.
- Successor shares the parent's `familyId` and inherits its `expiresAt` exactly (not extended).
- Returns the associated user (without `passwordHash`).
- After rotation, exactly one active token remains in the family.

## AC7 — Rotation rejections
File: `tests/integration/refreshTokenService.test.js`
- Unknown token → 401 `AppError`.
- Expired token → 401.
- Already-revoked token → 401.
- Inactive user → 401, and the entire family is revoked as a side effect.

## AC8 — Reuse detection
File: `tests/integration/refreshTokenService.test.js`
- Reusing a rotated/revoked token revokes the whole family and rejects.
- After reuse-triggered revocation, even the legitimate (unused) successor is subsequently rejected.

## AC9 — Concurrency
File: `tests/integration/refreshTokenService.test.js`
- Two simultaneous `rotateRefreshToken()` calls on the same token: exactly one fulfills, one rejects; the family never ends up with more than one active token.

## AC10 — Revoke and cleanup helpers
File: `tests/integration/refreshTokenService.test.js`
- `revokeFamilyByToken()` is idempotent and a silent no-op for an unknown token; revokes every active token in a known family.
- `revokeAllUserTokens()` revokes all of one user's tokens across families without touching another user's tokens.
- `deleteExpiredTokens(cutoff)` deletes only rows expired before the cutoff; leaves others intact.

## AC11 — Cookie helpers
File: `tests/unit/cookie.test.js`
- `setAuthCookies()` sets both cookies with configured names/values, `HttpOnly`, `Secure` per config, `SameSite` per config, access cookie path `/`, refresh cookie path `/api/v1/auth`, access `maxAge` from TTL, refresh `maxAge` from time remaining to `expiresAt`, no `Domain` attribute.
- `clearAuthCookies()` clears both cookies using the same name/path/HttpOnly/Secure/SameSite attributes used when setting.

## AC12 — `authenticate` happy path
File: `tests/integration/authenticate.test.js`
- Valid access cookie → 200, `req.user` built from fresh DB data, no `passwordHash`.
- `Authorization` header is ignored; the cookie is the only source of identity (header alone is not sufficient).

## AC13 — Uniform 401 on every authentication failure
File: `tests/integration/authenticate.test.js`
- Missing cookie, malformed cookie, tampered token, token for an inactive user, token for a non-existent user — all return status 401, code `UNAUTHENTICATED`, and the exact message `"Authentication required"`.

## AC14 — DB state changes apply to the next request
File: `tests/integration/authenticate.test.js`
- A role change on the user row is reflected on the very next request using the same (still-valid) access token.
- Deactivating the user mid-session rejects the next request with 401.

## AC15 — `authorizeRoles`
Files: `tests/unit/authorizeRoles.test.js` (setup-time + unit-level request behavior), `tests/integration/authorization.test.js` (end-to-end through HTTP)
- Calling with no roles, or any unknown role, throws synchronously at setup time (fail closed).
- Allowed role → `next()` with no error / 200 over HTTP.
- Disallowed role → `next(err)` 403 `FORBIDDEN` / 403 over HTTP, no role details leaked in the body.
- Missing `req.user` → `next(err)` 401 `UNAUTHENTICATED` / 401 over HTTP.

## AC16 — `csrfProtection`
Files: `tests/unit/csrfProtection.test.js` (unit, mocked req), `tests/integration/csrf.test.js` (through HTTP on a test-only route under `/api/v1`)
- Safe methods (GET/HEAD/OPTIONS) always pass.
- Unsafe methods (POST/PUT/PATCH/DELETE) without `X-Requested-With: XMLHttpRequest` → 403 `FORBIDDEN`.
- Unsafe method with header and no `Origin` (non-browser) → passes.
- Unsafe method with header and foreign `Origin` → 403.
- Unsafe method with header and `Origin` equal to the API's own scheme+host → passes (unit-level, explicit req mocking).
- Unsafe method with header and `Origin` listed in `CORS_ORIGINS` → passes (both unit and integration).
- Error message is generic; does not reveal which check failed.

## AC17 — Standard error format for auth/CSRF errors
Files: `tests/integration/authenticate.test.js`, `tests/integration/authorization.test.js`, `tests/integration/csrf.test.js`
- 401/403 responses use `{success:false, message, error:{code, requestId}}`; no `details`; no token/role/reason leakage in the body.

## AC18 — No secret leakage in logs
File: `tests/integration/authLogging.test.js`
- Successful authentication does not log the raw access token.
- Failed authentication (tampered token) does not log the raw/tampered token value.
- Failed authentication logs the `Cookie` header only as `[REDACTED]`.
- Issuing and rotating refresh tokens never logs the raw token (old or new).
- A rejected reuse attempt does not log the raw token either.

## AC19 — Reusable test helpers
File: `tests/helpers/auth.js` (infrastructure, consumed by every integration test above)
- `createUser()` — synthetic User fixture.
- `sessionCookies()` — valid access + persisted refresh token pair as a ready-to-use Cookie header.
- `accessCookieHeader()` / `refreshCookieHeader()` — single-cookie headers for tampering tests.
- `CSRF_HEADER` — the required `X-Requested-With` header.
- `createTestApp()` — test-only Express app wiring cookie-parser + this feature's middleware under `/api/v1`, without touching production routing.

## AC20 — No regressions; docs
Not covered by new tests in this feature; verified by re-running the existing suite (`tests/integration/health.test.js`, `cors.test.js`, `security.test.js`, etc.) unchanged after implementation, plus lint/format/build. `.env.example`, `.env.test.example` and `README.md` updates are implementation-phase documentation tasks, not test-writer deliverables.
