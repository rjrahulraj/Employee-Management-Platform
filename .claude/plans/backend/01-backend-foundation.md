# Plan 01: Backend Foundation

## 1. Metadata
- Feature ID: 01 | Area: backend | Branch: `feature/01-backend-foundation` (from latest `develop-backend`)
- Spec: `.claude/specs/backend/01-backend-foundation.md` (must be approved; resolve its open questions first)
- Status: DRAFT

## 2. Existing architecture
Empty `application/backend/` (or placeholder only). Nothing to preserve. This feature defines the conventions every later feature follows.

## 3. Technical decisions
Follow spec section 5 as approved: ESM, Express 5, Zod, Vitest + Supertest, ESLint flat config + Prettier, helmet, cors, pino + pino-http, dotenv. Pin Node LTS in `engines` and `.nvmrc`; use exact-minor versions chosen at install and record them in the README (AC18). No other dependencies.

Design notes:
- `createApp()` takes no globals; config is imported from `src/config`.
- `AppError(status, code, message, details?)` with helper subclasses/factories for the codes in the spec. Handler treats anything that is not an `AppError` (or a recognised body-parser error) as `INTERNAL_ERROR`.
- Health route lives in `routes/health.routes.js` and `controllers/health.controller.js`; no service needed (no logic).
- `routes/index.js` mounts feature routers under `/api/v1`, so later features only add one line.
- Logger is a single pino instance in `utils/logger.js` with redaction paths; `pino-http` uses it and the request ID.

## 4. Files to create (under `application/backend/`)
```text
package.json  .nvmrc  .env.example  .gitignore  README.md
eslint.config.js  .prettierrc  .prettierignore  vitest.config.js
src/app.js  src/server.js
src/config/index.js            (env schema, validation, frozen export)
src/constants/errorCodes.js    src/constants/httpStatus.js (only if useful)
src/utils/AppError.js  src/utils/response.js  src/utils/logger.js  src/utils/shutdown.js
src/middleware/requestId.js  requestLogger.js  security.js (helmet+cors)
src/middleware/validate.js  notFound.js  errorHandler.js
src/routes/index.js  src/routes/health.routes.js
src/controllers/health.controller.js
src/validators/        (empty with .gitkeep; first validators arrive with features)
tests/helpers/app.js  tests/helpers/logCapture.js
tests/unit/  config.test.js  appError.test.js  response.test.js  validate.test.js
             errorHandler.test.js  requestId.test.js  logger.test.js  shutdown.test.js
tests/integration/  health.test.js  notFound.test.js  bodyParsing.test.js
                    security.test.js  cors.test.js
```
Files to modify: none. Do not create `prisma/` (spec 02).

## 5. Database changes
None.

## 6. Implementation sequence (test-first)
Each step: write tests, confirm they fail for the right reason, implement, run tests.

1. **Tooling and scaffold.** `package.json` (scripts: `dev`, `start`, `test`, `lint`, `format`, `format:check`), ESLint, Prettier, Vitest config, `.gitignore`, `.nvmrc`, `.env.example`, folder skeleton. Verify `npm test` runs with zero tests passing cleanly or one smoke test.
2. **Config** (AC4, AC5). Tests first: defaults, invalid `PORT`, invalid `NODE_ENV`, `CORS_ORIGINS=*` in production, frozen object, secret-free messages. Then `src/config`.
3. **Errors and responses** (AC8). Tests for `AppError` and success/error helpers. Then implement.
4. **Request ID and logger** (AC11, AC14). Tests for valid/invalid inbound IDs, header echo, JSON output with request ID, redaction via captured stream. Then implement.
5. **App assembly and health** (AC1, AC2). Integration test for health, then `createApp()` with the middleware order from FR3 and the health route.
6. **404 and error handler** (AC3, AC8, AC9, AC10). Tests for unknown route, thrown `AppError`, sync/async unexpected errors, production vs development output, non-Error throws. Then implement.
7. **Body parsing** (AC6). Tests for malformed JSON (400) and oversized body (413), mapped in the error handler.
8. **Security headers and CORS** (AC12, AC13). Tests for helmet headers, no `X-Powered-By`, listed vs unlisted origin, preflight. Then implement `security.js`.
9. **Validate middleware** (AC7). Tests via a test-only route: invalid body/params/query, valid parsed values, stripped unknown fields, multiple errors. Then implement.
10. **Server and graceful shutdown** (AC15). Unit tests with a fake server and fake timers: close called, forced exit after timeout, repeated signal ignored. Then `server.js` and `utils/shutdown.js`.
11. **Docs and checks** (AC16-AC18). README (setup, scripts, env table, conventions for adding a feature, selected versions), final lint, format, full test run, manual `npm run dev` and `curl /api/v1/health`.

## 7. Test strategy
- **Unit:** config, AppError, response helpers, validate, error handler, request ID, logger redaction, shutdown.
- **Integration (Supertest, no DB):** health, 404, body parsing, security headers, CORS.
- **Security checks:** header presence, no stack/internal leakage in production mode, redaction of secrets in logs, CORS non-wildcard, unsafe request ID replaced.
- Tests must not depend on network, AWS, or a database. Set `NODE_ENV=test` and `LOG_LEVEL=silent` in the Vitest setup. Test-only routes are registered inside test helpers, never in production code.

## 8. Risks and dependencies
- Express 5 and ESM tooling versions: confirm compatible release lines at install (check helmet, pino-http, Vitest support). If a conflict appears, stop and ask rather than downgrading silently.
- Over-building: resist adding Swagger, rate limiting, DB readiness, or auth stubs; they belong to later specs.
- CORS credentials default may need change after the auth decision (spec 03); config already supports it.
- Spec 02 must add `DATABASE_URL` to the config schema and `.env.example` and extend health with readiness without breaking this contract.

## 9. Definition of done
- All 18 acceptance criteria in the spec are met and covered by tests.
- `npm test`, `npm run lint`, `npm run format:check` pass on a clean install.
- `npm run dev` starts the API and `GET /api/v1/health` responds.
- Only the dependencies in section 3 are added; versions recorded in the README.
- No secrets, no `.env` committed; no unrelated changes.
- Completion report and PR description prepared; waiting for human review.