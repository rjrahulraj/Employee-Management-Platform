# Spec 02: Database and Prisma

## 1. Metadata
- Feature ID: 02 | Name: database-and-prisma | Area: backend
- Branch: `feature/02-database-and-prisma` from latest `develop-backend`
- Plan: `.claude/plans/backend/02-database-and-prisma.md`
- Status: DRAFT, pending approval. Depends on: 01 (config, error handler, shutdown, test tooling).
- Assumes spec 01 as drafted (its open questions resolved as proposed). Tell me if any changed.

## 2. Objective
Add PostgreSQL and Prisma: the four core models, the first migration, constraints, a local database, a guarded test database, an idempotent synthetic seed, Prisma error mapping, and a DB readiness endpoint. No business endpoints.

## 3. User stories
- As a developer, I can start a local database, migrate it, and seed it with one command each.
- As a developer, tests run against an isolated test database that can never be a real one.
- As DevOps, I can run `migrate deploy` separately from app deploys and use a readiness check that reflects DB connectivity.

## 4. Functional requirements
FR1. Prisma schema defines `User`, `Employee`, `Department`, `AuditLog` (section 5).
FR2. One initial migration creates the schema, including the raw-SQL CHECK constraints in section 5.
FR3. A single shared Prisma client (`src/config/prisma.js`) is created once and disconnected during graceful shutdown (extends spec 01 FR10).
FR4. Config adds `DATABASE_URL` (required) and a test-database safety guard (section 6).
FR5. Local PostgreSQL runs through `application/docker-compose.yml`, with a development DB and a separate `_test` DB.
FR6. Seed script loads idempotent synthetic data (section 8).
FR7. Prisma errors map to the standard error format (section 7).
FR8. `GET /api/v1/health/ready` reports DB connectivity; `GET /api/v1/health` is unchanged.
FR9. Test helpers: apply migrations to the test DB before the run, and reset data between tests.
FR10. npm scripts: `db:generate`, `db:migrate`, `db:migrate:deploy`, `db:seed`, `db:reset` (dev only), `db:test:setup`.

## 5. Data model
Conventions: UUID primary keys (`@db.Uuid`, `@default(uuid())`); tables and columns in snake_case via `@map`/`@@map`; timestamps `Timestamptz(3)` with `createdAt` default now and `updatedAt` `@updatedAt`; Postgres enums via Prisma enums; no cascading deletes anywhere.

**Enums:** `Role {ADMIN, HR}`, `UserStatus {ACTIVE, INACTIVE}`, `EmployeeStatus {ACTIVE, INACTIVE}`.

| Model (table) | Fields | Constraints and indexes |
|---|---|---|
| `User` (`users`) | id, name VarChar(100), email VarChar(254), passwordHash VarChar(100), role Role, status UserStatus default ACTIVE, createdAt, updatedAt | unique(email); CHECK email = lower(email) |
| `Department` (`departments`) | id, name VarChar(100), description VarChar(500)?, createdAt, updatedAt | unique(name) |
| `Employee` (`employees`) | id, employeeCode VarChar(20), firstName VarChar(100), lastName VarChar(100), email VarChar(254), phone VarChar(20)?, departmentId, designation VarChar(100), joiningDate `Date`, status EmployeeStatus default ACTIVE, createdAt, updatedAt | unique(employeeCode); unique(email); CHECK email = lower(email); index(departmentId); index(status); FK departmentId to Department, `onDelete: Restrict` |
| `AuditLog` (`audit_logs`) | id, userId?, action VarChar(100), entityType VarChar(50), entityId VarChar(64), createdAt | FK userId to User, `onDelete: Restrict`; index(userId); index(entityType, entityId); index(createdAt) |

Design notes:
- Email is stored lowercase; services normalise before writing (specs 05/07). The CHECK is the DB-level backstop.
- `AuditLog.userId` is nullable for system or failed-login events. `entityId` has no FK (polymorphic). `action` is a string validated by code constants (a Postgres enum is costly to migrate). Audit rows are append-only: no update or delete paths exist.
- Users and employees are deactivated, never hard-deleted. Departments may be hard-deleted only when empty (the `Restrict` FK enforces this in the DB; the friendly check is spec 06).
- Name-search indexes are deferred to spec 08 (they depend on the search approach). Refresh-token or session tables, if needed, are added by spec 03. Extra audit columns (requestId, metadata) are added by spec 10.

## 6. Configuration
| Variable | Required | Rule |
|---|---|---|
| `DATABASE_URL` | yes | `postgresql://` or `postgres://` URL; value never logged |
| `BCRYPT_ROUNDS` | no, default 12 | integer 10-15; used by seed now and auth later |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_HR_EMAIL`, `SEED_HR_PASSWORD` | seed only | read by the seed script, not required to start the API |

Test-DB guard: when `NODE_ENV=test`, startup/test setup aborts unless the database name in `DATABASE_URL` ends with `_test`. Destructive helpers (`reset`, `db:reset`) refuse when `NODE_ENV=production` or the DB name does not match the expected dev/test pattern. `.env.example` and a `.env.test.example` hold placeholder values only.
Future AWS note: RDS credentials arrive as Secrets Manager values. Composing `DATABASE_URL` from them is handled in the ECS phase, not here.

## 7. API and error contracts
**Readiness:** `GET /api/v1/health/ready`, public. Runs `SELECT 1` with a 2 s timeout.
- `200`: `{ success: true, message: "Service is ready", data: { status: "ready" } }`
- `503`: standard error, `error.code = SERVICE_UNAVAILABLE`, generic message, no connection details.
The liveness endpoint stays DB-independent. The ALB/ECS health check should use liveness; readiness is for diagnostics and deploy verification.

**Prisma error mapping** (added to the central error handler, new code `SERVICE_UNAVAILABLE` 503):
| Prisma condition | Response |
|---|---|
| Unique violation (P2002) | 409 `CONFLICT`, `details` lists conflicting field names only, never values |
| Record not found (P2025) | 404 `NOT_FOUND` |
| FK violation (P2003) | 409 `CONFLICT` |
| Value too long / invalid value (P2000, P2006) | 400 `VALIDATION_ERROR` |
| Connection or timeout errors (P1001, P1002, P1008, P1017) | 503 `SERVICE_UNAVAILABLE` |
| Anything else (including client validation errors) | 500 `INTERNAL_ERROR`, generic message, logged with request ID |
Raw Prisma messages, SQL and meta are never returned.

## 8. Seed data (synthetic only)
- Idempotent (upsert on unique keys); safe to run repeatedly. Refuses to run when `NODE_ENV=production`.
- One ADMIN and one HR user; emails and passwords come from the `SEED_*` variables (no credentials in source); passwords hashed with bcrypt using `BCRYPT_ROUNDS`.
- About 4 departments and about 12 employees across them, mixed ACTIVE/INACTIVE, obviously fake names, `example.com` emails and fake phone numbers.
- No real personal data, ever.

## 9. Business and security rules
- Business rules (uniqueness, deactivation, delete protection) are enforced in the DB as the last line; services (later specs) provide friendly errors first.
- Prisma safe query APIs only; any raw SQL (readiness, test reset, migration CHECKs) is static or parameterised, never built from input.
- `passwordHash` is excluded from reads by the services later; this spec adds nothing that selects it.
- Migrations must be backward compatible for production (expand then contract). Never edit an applied migration.
- Test and seed tooling must be unable to target a non-test or production database by mistake (guards in section 6).

## 10. Authorization
None. `/health/ready` is public and exposes no sensitive data.

## 11. Edge cases
- DB down at startup (app should start; readiness returns 503) and mid-run (503 mapping, recovery without restart).
- Duplicate user email differing only by case; employee email with uppercase.
- Employee with non-existent `departmentId`; deleting a department that has employees; deleting a user that has audit logs.
- Null/overlong values at the DB boundary; invalid enum values.
- Seed run twice; seed with missing `SEED_*` variables; seed under `NODE_ENV=production`.
- `DATABASE_URL` missing, malformed, or (in test) not ending `_test`.
- Parallel test files sharing the DB.

## 12. Acceptance criteria
- AC1. `prisma migrate deploy` on an empty database succeeds; `prisma migrate status` is clean and `prisma migrate diff` shows no schema drift.
- AC2. All four tables, enums, FKs, unique constraints and indexes in section 5 exist (verified by integration tests or catalog queries).
- AC3. Duplicate `users.email` (including different case) is rejected; duplicate `employees.email`, `employeeCode` and `departments.name` are rejected.
- AC4. Inserting an uppercase email into `users` or `employees` is rejected by the CHECK constraint.
- AC5. Creating an employee with an unknown `departmentId` fails with an FK error.
- AC6. Deleting a department that has employees fails; deleting a user that has audit logs fails.
- AC7. Default values apply: status `ACTIVE`, timestamps set, `updatedAt` changes on update.
- AC8. Startup fails with a clear, secret-free message when `DATABASE_URL` is missing or malformed.
- AC9. With `NODE_ENV=test`, a `DATABASE_URL` not ending `_test` aborts setup; the reset helper and `db:reset` refuse in production.
- AC10. `/health/ready` returns 200 when the DB is reachable and 503 `SERVICE_UNAVAILABLE` (no details) when it is not or the 2 s timeout is hit; `/health` stays 200 either way.
- AC11. Each Prisma error in section 7 maps to its status and code; responses contain no SQL, no raw Prisma text and no field values.
- AC12. The Prisma client disconnects during graceful shutdown (unit-tested with a fake client).
- AC13. Seed creates the expected users, departments and employees; a second run creates no duplicates; password hashes verify with bcrypt; it fails clearly without `SEED_*` variables and in production.
- AC14. Integration tests run against the `_test` database and reset data between tests, with no cross-test leakage.
- AC15. `npm test`, `npm run lint`, `npm run format:check` pass on a clean checkout after `npm run db:test:setup`.
- AC16. `.env.example`, `.env.test.example`, README (setup, scripts, migration rules, selected versions) are updated; no secrets committed.

## 13. Out of scope
CRUD or business endpoints; auth, JWT, roles logic (spec 03); audit-writing service (spec 10); search indexes (spec 08); token/session tables; soft-delete columns beyond `status`; RDS, Terraform, Secrets Manager wiring; Dockerfile for the app; backups; DB triggers or row-level security.

## 14. Open questions (confirm before implementation)
1. **IDs:** UUID (proposed, avoids enumeration) or auto-increment integers?
2. **Naming:** snake_case tables/columns via `@map` (proposed) or Prisma default PascalCase/camelCase?
3. **PostgreSQL major version** for local Docker: should match the planned RDS version. Which one, and is Docker Compose acceptable for the local DB?
4. **bcrypt (native, as in your context) or bcryptjs (pure JS)?** Native needs a Debian-slim image, not Alpine, in Docker later.
5. **Audit columns:** add `requestId`/`metadata` now, or in spec 10 (proposed)?