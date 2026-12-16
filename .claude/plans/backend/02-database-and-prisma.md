# Plan 02: Database and Prisma

## 1. Metadata
- Feature ID: 02 | Area: backend | Branch: `feature/02-database-and-prisma` (from latest `develop-backend`, after 01 is merged)
- Spec: `.claude/specs/backend/02-database-and-prisma.md` (approved, open questions resolved)
- Status: DRAFT

## 2. Existing architecture (from spec 01)
`createApp()`, frozen config in `src/config`, `AppError` + central error handler, response helpers, `validate`, pino logger, `utils/shutdown.js`, health route (liveness), Vitest + Supertest, ESLint/Prettier. No DB code exists.

## 3. Technical decisions
- Prisma: current stable major, pinned. `prisma` as a devDependency, `@prisma/client` as a dependency. If the selected major requires a driver adapter (e.g. `@prisma/adapter-pg`), `prisma.config.*`, or a custom generator output, follow its official docs and add only what it requires, recording the reason in the README. Do not drop to an older major without approval.
- `bcrypt` (or `bcryptjs` per spec Q4) added as a dependency, justified by the seed and spec 03.
- No other new dependencies (no faker, no pg beyond what Prisma requires).
- Shared client in `src/config/prisma.js` exporting one instance; services import it (no repository layer).
- Prisma error mapping lives in `src/utils/prismaErrors.js` and is called from the existing error handler.
- Readiness logic in `src/services/health.service.js` (DB access belongs to services); controller stays thin.
- CHECK constraints are added by editing the generated migration SQL before first apply (`migrate dev --create-only`).
- Integration tests run in a single worker (`fileParallelism: false` for the integration project) against one `_test` DB; reset by a single `TRUNCATE ... RESTART IDENTITY CASCADE` over the four tables.

## 4. Files to create or modify (under `application/`)
Create:
```text
docker-compose.yml                       (postgres service; init script creates <name>_test DB)
docker/postgres/init-test-db.sql
backend/prisma/schema.prisma
backend/prisma/migrations/<timestamp>_init/migration.sql   (generated + CHECKs)
backend/prisma/seed.js
backend/prisma.config.*                  (only if the Prisma major requires it)
backend/.env.test.example
backend/src/config/prisma.js
backend/src/utils/prismaErrors.js
backend/src/services/health.service.js
backend/tests/helpers/db.js              (guard, resetDb, connect/disconnect)
backend/tests/helpers/globalSetup.js     (guard + migrate deploy on test DB)
backend/tests/unit/    databaseConfig.test.js  prismaErrors.test.js  prismaShutdown.test.js  seedGuards.test.js
backend/tests/integration/  schemaConstraints.test.js  healthReady.test.js
                            prismaErrorHandling.test.js  seed.test.js
```
Modify: `package.json` (deps, scripts), `src/config/index.js` (DATABASE_URL, BCRYPT_ROUNDS, test-DB guard), `src/constants/errorCodes.js` (+`SERVICE_UNAVAILABLE`), `src/middleware/errorHandler.js` (Prisma mapping), `src/utils/shutdown.js` and `src/server.js` (disconnect hook), `src/routes/health.routes.js` and `src/controllers/health.controller.js` (+ready), `vitest.config.js` (unit/integration projects, globalSetup), `.env.example`, `.gitignore` (confirm `.env*` ignored except examples), `README.md`.

## 5. Database changes
Initial migration `init` creating enums, `users`, `departments`, `employees`, `audit_logs`, FKs (all `Restrict`), unique constraints, indexes, plus:
```sql
ALTER TABLE users     ADD CONSTRAINT users_email_lowercase     CHECK (email = lower(email));
ALTER TABLE employees ADD CONSTRAINT employees_email_lowercase CHECK (email = lower(email));
```
Details exactly as in spec section 5. Never edit this migration after it is applied anywhere shared.

## 6. Implementation sequence (test-first)
Each step: write tests, confirm they fail for the right reason, implement, run.

1. **Config and guards** (AC8, AC9). Tests for missing/malformed `DATABASE_URL`, test DB not ending `_test`, `BCRYPT_ROUNDS` range, secret-free messages. Add deps and config changes. *Result: config rejects unsafe DB settings.*
2. **Local DB and test harness.** Compose file + init script, `.env.test.example`, `tests/helpers/db.js`, `globalSetup.js`, Vitest projects, scripts `db:test:setup`. Verify the guard refuses a non-test URL. *Result: an isolated, guarded test DB.*
3. **Schema and migration** (AC1-AC7). Write `schemaConstraints.test.js` first (duplicates incl. case, uppercase CHECK, FK failures, restrict deletes, defaults, `updatedAt`, enum rejection, catalog checks for indexes). Then `schema.prisma`, `migrate dev --create-only`, add CHECK SQL, apply, `generate`. Run `migrate status` and `migrate diff` for drift. *Result: schema live and constraint-verified.*
4. **Client and shutdown** (AC12). Test with a fake client: `$disconnect` called once on shutdown. Add `src/config/prisma.js`, wire the hook in `shutdown.js`/`server.js`. *Result: clean connection teardown.*
5. **Error mapping** (AC11). Unit tests with fabricated Prisma known-request errors for each code, plus a generic and a validation error; integration test triggers a real duplicate through a test-only route. Implement `prismaErrors.js`, add `SERVICE_UNAVAILABLE`, hook into the handler. Confirm no SQL/meta/values leak. *Result: consistent, safe DB error responses.*
6. **Readiness** (AC10). Tests: reachable gives 200; stubbed `$queryRaw` rejection gives 503; hanging query hits the 2 s timeout (fake timers); liveness unaffected. Implement service, controller, route. *Result: DB-aware readiness check.*
7. **Seed** (AC13). Tests: counts, idempotent second run, bcrypt compare succeeds, missing `SEED_*` fails, production refused. Implement `seed.js` using upserts and the `SEED_*` variables; add `db:seed`, `db:reset` (guarded). *Result: repeatable synthetic dev data.*
8. **Docs and final checks** (AC14-AC16). Update README (setup flow: compose up, migrate, seed, test setup; migration rules: new migration per change, expand/contract, `deploy` vs `dev`; versions), `.env.example`. Run lint, format check, full tests from a clean DB. *Result: documented, verified setup.*

## 7. Test strategy
- **Unit:** config guards, Prisma error mapper, shutdown disconnect, seed guards.
- **Integration (real `_test` DB):** schema constraints, seed, readiness, error handling through the real app.
- **Security checks:** guard refuses non-test/prod DB, no secrets or SQL in errors or logs, no credentials in source (seed reads env), hashes are bcrypt.
- Reset data in `beforeEach` for DB tests; single worker; never touch the dev DB from tests.

## 8. Risks and dependencies
- Prisma major differences (adapter, config file, generator output, error shapes): verify the mapped error codes against the installed version and adjust the mapper tests, not the spec contract.
- Native bcrypt build or binary issues on the dev machine or later Alpine images; fall back per spec Q4.
- CHECK constraints are invisible to Prisma drift detection; keep them in the migration only and document it.
- Migration safety in AWS: `migrate deploy` runs as a separate pipeline step (phase 5-7); keep migrations backward compatible.
- Spec 03 may need extra tables (refresh tokens); spec 10 adds audit columns; both go in new migrations.

## 9. Definition of done
- All 16 acceptance criteria met and covered by tests.
- Clean-checkout flow works: `docker compose up -d`, `db:migrate`, `db:seed`, `db:test:setup`, then `npm test`, lint and format pass.
- No drift between `schema.prisma` and migrations; initial migration committed and unedited after apply.
- Only the approved dependencies added; versions recorded in the README.
- No secrets, no real data, no unrelated changes. Completion report and PR description prepared; waiting for human review.