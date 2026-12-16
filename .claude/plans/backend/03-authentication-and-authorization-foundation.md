# Plan 03: Authentication and Authorization Foundation

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 03 |
| Branch | `feature/03-authentication-and-authorization-foundation` (from latest `develop-backend`) |
| Spec | `.claude/specs/backend/03-authentication-and-authorization-foundation.md` (approved, open questions resolved) |
| Dependencies | 01 and 02 merged |

## 2. Existing architecture to build on
Frozen config in `src/config/index.js`, `AppError` and central error handler, `routes/index.js` mounting under `/api/v1`, pino logger with redaction, shared Prisma client (`src/config/prisma.js`), `User` with `Role` and `UserStatus`, `_test` database with reset and global-setup helpers, Vitest unit and integration projects. Inspect these first and follow their patterns; no refactoring beyond what this plan lists.

## 3. Technical decisions
Follow spec sections 6 to 10. Add exactly two dependencies: `jose` and `cookie-parser` (versions pinned and recorded in the README). Everything else uses Node `crypto`. Extend the existing frozen config rather than adding a second config object. No password-hashing code here (Feature 04).

Rotation and reuse implementation notes:
- Rotate inside `prisma.$transaction`: find by hash; atomic claim with `updateMany({ where: { id, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } })`; claim count 1 means create the successor and set `replacedById`; count 0 means reuse or lost race.
- Family revocation for reuse or inactive users runs **after** the transaction ends, so it commits; then throw the 401.
- Successor `expiresAt` copies the parent's.

## 4. Files
Create:
```text
prisma/migrations/<timestamp>_add_refresh_tokens/migration.sql   (generated)
src/constants/roles.js            (Role values re-exported for middleware, no duplication of DB enum)
src/constants/auth.js             (header name, cookie paths, error messages)
src/utils/token.js                (signAccessToken, verifyAccessToken, generateRefreshToken, hashRefreshToken)
src/utils/cookie.js               (setAuthCookies, clearAuthCookies)
src/services/refreshToken.service.js
src/middleware/authenticate.js  authorizeRoles.js  csrfProtection.js
tests/helpers/auth.js             (createUser, sessionCookies, csrf headers, test-only router helper)
tests/unit/       authConfig.test.js  token.test.js  cookie.test.js  authorizeRoles.test.js  csrfProtection.test.js
tests/integration/ refreshTokenSchema.test.js  refreshTokenService.test.js  authenticate.test.js
                   authorization.test.js  csrf.test.js  authLogging.test.js
```
Modify: `prisma/schema.prisma` (RefreshToken, User relation), `src/config/index.js` (auth settings and validation), `src/app.js` (add `cookie-parser` after the body parser), `src/routes/index.js` (mount `csrfProtection` for `/api/v1` before feature routers), `tests/helpers/db.js` (reset includes `refresh_tokens`), `package.json`, `.env.example`, `.env.test.example`, `vitest.config.js` (test `JWT_ACCESS_SECRET`), `README.md`.

## 5. Database changes
One new migration for `refresh_tokens` exactly as in spec section 9. Do not modify applied migrations.

## 6. Implementation sequence (test-first)
Each step: write tests, see them fail for the right reason, implement, run.

1. **Config and dependencies** (AC1). Tests for missing, short and placeholder secret, TTL bounds, cookie settings, `SameSite=none` rejection, defaults, secret-free messages. Add `jose`, `cookie-parser`, config changes. *Result: unsafe auth settings cannot start the app.*
2. **Access tokens** (AC2). Tests for valid, tampered, wrong secret, expired, wrong issuer or audience, `alg: none`, other algorithms, malformed, claim set without role. Implement sign and verify with fixed HS256. *Result: trustworthy access-token utilities.*
3. **Refresh-token primitives** (AC3). Tests for length, base64url, uniqueness, deterministic SHA-256 hex hash. Implement `generateRefreshToken` and `hashRefreshToken`. *Result: opaque tokens with hash-only storage.*
4. **Schema and migration** (AC4). Schema tests first (unique hash, FK restrict, indexes, self-relation `SetNull`), then model, `migrate dev --create-only`, apply, generate, drift check. Update reset helper. *Result: refresh-token table in place.*
5. **Refresh-token service** (AC5-AC10). Integration tests: issue, rotate success and inheritance, unknown, expired, revoked, inactive user, reuse revokes family, concurrent rotation via `Promise.all`, revoke by token idempotency, revoke all for user, delete expired. Implement as in section 3. *Result: rotation, reuse detection and revocation, transaction-safe.*
6. **Cookie helpers and parser** (AC11). Tests for attributes per environment and matching clear attributes; wire `cookie-parser`. *Result: consistent cookie security attributes.*
7. **authenticate** (AC12-AC14, AC17). Tests through a test-only route: valid cookie, header ignored, every failure gives an identical 401, inactive and missing users, role change effective on next request, no `passwordHash` on `req.user`. Implement. *Result: identity from a verified cookie plus fresh DB state.*
8. **authorizeRoles** (AC15). Tests: allowed, forbidden, no `req.user`, setup-time failures. Implement. *Result: fail-closed role checks.*
9. **csrfProtection** (AC16). Tests: safe methods, missing header, foreign origin, same-origin, listed origin, applied under `/api/v1` via a test-only route. Implement and mount in `routes/index.js`. *Result: CSRF protection for all cookie-authenticated writes.*
10. **Logging and helpers** (AC18, AC19). Captured-log test across successful and failed auth, token issuance and rotation; finish `tests/helpers/auth.js` for later features. *Result: no token leakage, reusable test tooling.*
11. **Docs and final checks** (AC20). `.env.example` (placeholder secret plus generation hint: `node -p "require('crypto').randomBytes(48).toString('base64url')"`), `.env.test.example`, README (auth design summary, cookie and CSRF rules, dev `CORS_ORIGINS` note, versions). Run full tests, lint, format; confirm health tests unchanged. *Result: documented, verified feature.*

## 7. Test strategy
- **Unit:** config, token utilities, cookies, `authorizeRoles`, `csrfProtection`.
- **Integration (real `_test` DB):** schema, refresh-token service including concurrency, `authenticate`, authorization, CSRF, logging.
- **Security tests:** algorithm confusion, tampering, forged or foreign-origin writes, role and status changes, reuse, token leakage in logs and responses.
- Test-only routes live in test helpers, never in production code. Never touch non-test databases.

## 8. Risks and dependencies
- `jose` requires the secret as bytes and async APIs; confirm behaviour for the installed major, but keep the algorithm fixed.
- CSRF origin comparison depends on correct `TRUST_PROXY` behind the ALB; document and test with forwarded headers.
- Per-request user lookup adds one query; acceptable now, revisit only with evidence.
- A two-tab simultaneous refresh can log the user out (accepted in spec 11).
- Feature 04 and 05 must follow section 14 of the spec; flag any conflict instead of changing this feature.
- Token cleanup is not scheduled; rows grow until a later task calls `deleteExpiredTokens`.

## 9. Definition of done
- All 20 acceptance criteria pass with tests written first.
- Migration applies on a clean DB; no drift; no applied migration edited.
- `npm test`, lint and format pass; existing health and app tests unchanged.
- Only `jose` and `cookie-parser` added; versions recorded.
- No secrets in source; `.env.example` placeholders rejected by config.
- No unrelated changes; completion report and PR description prepared; waiting for human review.