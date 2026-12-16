# Spec 03: Authentication and Authorization Foundation

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 03 |
| Area | Backend |
| Branch | `feature/03-authentication-and-authorization-foundation` (from latest `develop-backend`) |
| Plan | `.claude/plans/backend/03-authentication-and-authorization-foundation.md` |
| Status | DRAFT, pending approval |
| Dependencies | 01 (config, errors, CORS, logging), 02 (Prisma, User, test DB) |

## 2. Objective
Build the reusable auth mechanism: access-token JWTs and rotating refresh tokens carried in HttpOnly cookies, authentication and role middleware, CSRF protection, and the refresh-token store with rotation, reuse detection and revocation.
Login, logout, refresh and `/auth/me` endpoints are Feature 04, which only wires these pieces to routes.

## 3. Approved design (Option A)
Both tokens travel in HttpOnly cookies, never in response bodies or JS-readable storage. Logout is a server-side revocation, not a client-side delete. Same-origin deployment (ALB serves `/` and `/api/*`; Vite proxy locally).

## 4. User stories
- As a user, protected APIs verify my identity without exposing tokens to browser scripts.
- As an administrator, access is restricted by role, and deactivation or role changes take effect immediately.
- As the system, stolen or replayed refresh tokens are detected and the session family is revoked.

## 5. Functional requirements
- FR1. Sign and verify JWT access tokens.
- FR2. Generate opaque, random refresh tokens; persist only their SHA-256 hash.
- FR3. Refresh-token service: issue, rotate (with reuse detection), revoke by token (family), revoke all of a user's tokens, delete old expired rows.
- FR4. `authenticate` middleware: verify the access cookie and load the current user from the DB.
- FR5. `authorizeRoles(...roles)` middleware.
- FR6. `csrfProtection` middleware applied to every state-changing `/api/v1` request.
- FR7. Cookie helpers to set and clear both auth cookies.
- FR8. Test helpers that create users and authenticated sessions for later features.
- FR9. Tokens, token hashes and cookie values never appear in response bodies or logs.

## 6. Technical decisions
| Concern | Decision |
|---|---|
| JWT library | `jose`; algorithm fixed to HS256 on sign and verify, never read from the token header |
| Access token | 15 min; claims `sub`, `iat`, `exp`, `iss`, `aud` only (no role, email or other PII) |
| Refresh token | 32 random bytes (256-bit), base64url, opaque; stored as SHA-256 hex |
| Refresh lifetime | 7 days **absolute per session**: a rotated token inherits its parent's `expiresAt`, so a family never outlives its first token |
| Authentication source | Access **cookie only**; the `Authorization` header is ignored |
| Authorization | Role from the DB on every request (`ADMIN`, `HR`) |
| Cookies | HttpOnly; Secure in production; SameSite `strict` by default (`lax` allowed); access path `/`; refresh path `/api/v1/auth`; no Domain attribute |
| CSRF | SameSite + Origin check + required custom header (section 8) |
| Dependencies | `jose`, `cookie-parser`; hashing and random bytes use Node `crypto` |

## 7. Configuration (extends the frozen config from 01/02)
| Variable | Rule |
|---|---|
| `JWT_ACCESS_SECRET` | required; at least 32 bytes; placeholder value from `.env.example` rejected; never logged |
| `JWT_ISSUER`, `JWT_AUDIENCE` | non-empty; defaults `employee-platform-api` / `employee-platform-web` |
| `ACCESS_TOKEN_TTL` | default `15m`; format `<n>s|m|h`; between 1 minute and 1 hour |
| `REFRESH_TOKEN_TTL_DAYS` | default `7`; integer 1-30 |
| `ACCESS_COOKIE_NAME`, `REFRESH_COOKIE_NAME` | defaults `accessToken`, `refreshToken` |
| `COOKIE_SECURE` | default true in production, false otherwise |
| `COOKIE_SAME_SITE` | `strict` (default) or `lax`; `none` is rejected until a cross-site CSRF strategy is approved |

`CORS_CREDENTIALS=true` is required only when the frontend origin differs from the API origin (for example Vite without proxy). Origins stay explicit; wildcard with credentials is already rejected by Feature 01. Local dev: set `CORS_ORIGINS` to the Vite origin so the CSRF origin check passes.

## 8. Contracts
**Middleware**
- `authenticate`: read the access cookie, verify (signature, HS256, issuer, audience, expiry), load `{id, name, email, role, status}` from the DB, require `status = ACTIVE`, set `req.user = {id, name, email, role}`. `passwordHash` is never selected.
- `authorizeRoles(...roles)`: requires `req.user`; role not listed gives 403 `FORBIDDEN`. Calling it with no roles or an unknown role throws at route-definition time (fail closed).
- `csrfProtection`: GET, HEAD and OPTIONS pass. POST, PUT, PATCH and DELETE require header `X-Requested-With: XMLHttpRequest`; if an `Origin` header is present it must equal the API's own origin (scheme and host, honouring trust-proxy) or be listed in `CORS_ORIGINS`. Failure gives 403 `FORBIDDEN`, generic message. Mounted once for all of `/api/v1`, before feature routers.

**Errors:** every authentication failure returns the same 401 `UNAUTHENTICATED` body ("Authentication required") whether the token is missing, malformed, expired, tampered, or the user is missing or inactive. Reasons are logged at debug level without token values.

**Refresh-token service (no HTTP):**
- `issueRefreshToken(userId, {familyId?, expiresAt?}, tx?)` returns `{ rawToken, expiresAt, familyId }`; a new family and `now + TTL` when not given.
- `rotateRefreshToken(rawToken)`: in one transaction atomically claim the token (`revokedAt` null and unexpired), issue its successor (same family, inherited `expiresAt`, `replacedById` link), and return `{ user, rawToken, expiresAt }`. Rejects with 401 on: unknown, expired, revoked token, or user not `ACTIVE`. A revoked token being presented again (reuse), or losing a concurrent claim, revokes every active token in the family (executed outside the rolled-back transaction so it commits) and then rejects.
- `revokeFamilyByToken(rawToken)`: idempotent; unknown token is a silent no-op.
- `revokeAllUserTokens(userId)`: used by later specs on deactivation, role change and password change.
- `deleteExpiredTokens(olderThan)`: for a future scheduled cleanup; scheduling is out of scope.

**Cookies:** access cookie `maxAge` = access TTL; refresh cookie `maxAge` = time left until its `expiresAt`. Clearing uses identical name, path and attributes.

## 9. Database requirements
New migration adding `RefreshToken` (table `refresh_tokens`), following spec 02 conventions (UUID ids, snake_case mapping, `Timestamptz(3)`):

| Field | Notes |
|---|---|
| id | UUID PK |
| userId | FK to User, `onDelete: Restrict` |
| tokenHash | VarChar(64), unique |
| familyId | UUID |
| expiresAt | timestamp |
| revokedAt | nullable |
| replacedById | nullable self-relation, `onDelete: SetNull` |
| createdAt | default now |

Indexes: userId, familyId, expiresAt. Add `refreshTokens RefreshToken[]` on User. Reuse the existing `Role` and `UserStatus` enums; do not duplicate role or status fields. Never edit applied migrations. Update the test reset helper to include the new table.

## 10. Security rules
- Reject algorithms other than HS256 (including `none`), and tokens with wrong issuer or audience.
- Never store, return or log raw refresh tokens, hashes, access tokens or cookie values.
- Role and status always come from the DB, never from the token.
- Tokens are never accepted from query strings or request bodies.
- Constant generic errors; no hints about which check failed.
- No custom crypto beyond Node `crypto` primitives and `jose`.

## 11. Edge cases
- Header-only or query-string tokens (ignored, so 401); malformed, truncated, or `alg: none` tokens; token signed with another secret, issuer or audience.
- Token valid but user inactive, or role changed since issuance.
- Unknown, expired, revoked, or already-rotated refresh token; reuse after logout.
- Two simultaneous rotations of one token: exactly one succeeds, never two active tokens in a family (a rare two-tab race may force re-login; accepted).
- Origin header absent (non-browser) but custom header present; Origin present but foreign.
- Clock skew near expiry; `Secure` cookie on plain-HTTP localhost.

## 12. Acceptance criteria
- AC1. Config rejects a missing, short or placeholder secret, invalid TTL or cookie settings and `SameSite=none`, with secret-free messages; defaults apply.
- AC2. Access tokens are HS256 with only the listed claims; valid tokens verify; tampered, wrong-secret, expired, wrong issuer or audience, `alg: none`, other-algorithm and malformed tokens are rejected.
- AC3. Refresh tokens are 256-bit random and unique; only the SHA-256 hash is persisted; raw values never appear in DB, logs or response bodies.
- AC4. The migration creates `refresh_tokens` with the unique, FK and index rules above; applies cleanly; no schema drift.
- AC5. `issueRefreshToken` creates a new family with `expiresAt` = now + configured TTL.
- AC6. Rotation revokes the old token, links `replacedById`, creates a same-family successor that inherits `expiresAt`, atomically.
- AC7. Rotation rejects unknown, expired and revoked tokens and inactive users; an inactive user's family is revoked.
- AC8. Reuse of a rotated or revoked token revokes the entire family; later use of any token in it is rejected.
- AC9. Concurrent rotations of one token: at most one succeeds and a family never has two active tokens.
- AC10. `revokeFamilyByToken` is idempotent and non-leaky; `revokeAllUserTokens` revokes all of a user's active tokens; `deleteExpiredTokens` deletes only rows expired before the cutoff.
- AC11. Cookie helpers set the configured name, HttpOnly, Secure, SameSite, path and maxAge for both cookies; clearing uses matching attributes.
- AC12. `authenticate` accepts a valid access cookie, sets `req.user` from fresh DB data without `passwordHash`, and ignores the `Authorization` header.
- AC13. Missing, malformed, expired or tampered tokens and missing or `INACTIVE` users return 401 `UNAUTHENTICATED` with identical bodies.
- AC14. A role or status change in the DB applies to the next request using the same token.
- AC15. `authorizeRoles` passes permitted roles, returns 403 for others and 401 without `req.user`; invalid configuration throws at setup.
- AC16. `csrfProtection` passes safe methods; returns 403 for unsafe requests without the header or with a foreign Origin; passes same-origin and listed origins; verified on a test-only route under `/api/v1`.
- AC17. Auth and CSRF errors use the standard format with `requestId` and no token or reason details.
- AC18. A captured-log test shows no token, hash or cookie value is logged, including during failed authentication.
- AC19. `tests/helpers/auth.js` provides user creation and authenticated-session helpers, and is used by this feature's tests.
- AC20. Existing health and application behaviour is unchanged; tests, lint and format pass; `.env.example`, `.env.test.example` and README are updated.

## 13. Out of scope
Login, logout, refresh and `/auth/me` endpoints and login rate limiting (04); password hashing helpers and password policy (04/05); frontend auth; password reset, email verification, MFA, OAuth; Bearer-header authentication; RS256/JWKS; fine-grained permissions; scheduled token cleanup; audit entries for auth events (10).

## 14. Dependencies and constraints for later specs
- 04 must place refresh and logout endpoints under `/api/v1/auth` (cookie path), set cookies via these helpers, and never return tokens in bodies.
- 05 must call `revokeAllUserTokens` on deactivation, role change and password change.
- The frontend must send `X-Requested-With: XMLHttpRequest` and `credentials: include`, and refresh at most once per 401.

## 15. Open questions
1. Refresh lifetime is absolute (7 days then re-login, proposed) rather than sliding. Confirm?
2. Strict reuse handling (a simultaneous double refresh can force re-login) versus a short grace window. Strict is proposed. Confirm?
3. Access token carries no role claim; the DB is the only source of role. Confirm?