# Test Cases: Database and Prisma (Feature 02)

## Overview

Feature ID: 02 | Name: database-and-prisma | Area: backend  
Spec: `.claude/specs/backend/02-database-and-prisma.md`  
Plan: `.claude/plans/backend/02-database-and-prisma.md`  
Test file locations:
- Unit tests: `application/backend/tests/unit/`
- Integration tests: `application/backend/tests/integration/`
- Helpers: `application/backend/tests/helpers/`

---

## Test Case Inventory

### AC8 — Startup fails with a clear, secret-free message when DATABASE_URL is missing or malformed

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 8.1 | Missing DATABASE_URL causes process.exit(1) | Unit | `process.exit(1)` is called; "Configuration error" is logged |
| 8.2 | Missing DATABASE_URL logs "Configuration error" | Unit | `console.error` message contains "Configuration error" |
| 8.3 | Non-PostgreSQL DATABASE_URL causes process.exit(1) | Unit | mysql:// URL is rejected; process.exit(1) is called |
| 8.4 | postgresql:// scheme is accepted | Unit | Config loads without error |
| 8.5 | postgres:// scheme is accepted | Unit | Config loads without error |
| 8.6 | DATABASE_URL value is not echoed in error message | Unit | Error message does not contain the malformed URL value |

---

### AC9 — With NODE_ENV=test, DATABASE_URL not ending _test aborts; reset helpers refuse in production

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 9.1 | test mode + DB name without _test → process.exit(1) | Unit | Startup aborted; "Configuration error" logged |
| 9.2 | test mode + wrong DB name → error mentions _test | Unit | Error message mentions "_test" requirement |
| 9.3 | test mode + DB name ending _test → succeeds | Unit | Config loads; NODE_ENV=test |
| 9.4 | development mode + DB name without _test → succeeds | Unit | No test-DB guard applies |
| 9.5 | Credentials not leaked in test-DB guard error | Unit | Error message does not contain DB password |
| 9.6 | resetDb() refuses when DB name is not _test | Integration | Throws an error referencing _test requirement |
| 9.7 | resetDb() refuses when NODE_ENV is production | Integration | Throws an error referencing production refusal |

---

### AC10 — /health/ready returns 200 when DB is reachable, 503 when it is not

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 10.1 | Returns 200 when DB is reachable | Integration | Status 200; `data.status === "ready"` |
| 10.2 | Returns success:true when DB is reachable | Integration | `body.success === true` |
| 10.3 | Message is "Service is ready" on success | Integration | `body.message === "Service is ready"` |
| 10.4 | Returns 503 when DB query rejects | Integration | Status 503; `body.success === false` |
| 10.5 | Returns SERVICE_UNAVAILABLE code on 503 | Integration | `body.error.code === "SERVICE_UNAVAILABLE"` |
| 10.6 | 503 response contains no connection details | Integration | Body does not expose host, port, DB name or credentials |
| 10.7 | Returns 503 when DB query times out after 2 s | Integration | Status 503 after fake timer advances 2001 ms |
| 10.8 | GET /health still returns 200 when DB is unavailable | Integration | Liveness endpoint is unaffected by DB state |
| 10.9 | /health/ready requires no authentication | Integration | No auth header needed; still responds |

---

### AC11 — Each Prisma error maps to its status/code; no SQL, raw text or field values in responses

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 11.1 | P2002 → 409 CONFLICT | Unit | `result.status === 409`; `result.code === "CONFLICT"` |
| 11.2 | P2002 details include field names from meta.target | Unit | `details` array contains `{field, message}` per target field |
| 11.3 | P2002 details never include field values | Unit | Serialized result does not contain the conflicting value |
| 11.4 | P2002 message does not contain raw Prisma text | Unit | Message does not contain "Unique constraint failed" |
| 11.5 | P2002 with no meta.target returns no details | Unit | `details` is undefined or empty |
| 11.6 | P2025 → 404 NOT_FOUND | Unit | `result.status === 404`; `result.code === "NOT_FOUND"` |
| 11.7 | P2003 → 409 CONFLICT | Unit | `result.status === 409`; `result.code === "CONFLICT"` |
| 11.8 | P2003 message does not expose FK SQL | Unit | Message does not contain "Foreign key constraint" |
| 11.9 | P2000 → 400 VALIDATION_ERROR | Unit | `result.status === 400`; `result.code === "VALIDATION_ERROR"` |
| 11.10 | P2006 → 400 VALIDATION_ERROR | Unit | `result.status === 400`; `result.code === "VALIDATION_ERROR"` |
| 11.11 | PrismaClientInitializationError → 503 SERVICE_UNAVAILABLE | Unit | `result.status === 503`; `result.code === "SERVICE_UNAVAILABLE"` |
| 11.12 | PrismaClientInitializationError message is generic | Unit | Message does not contain connection host/port |
| 11.13 | PrismaClientRustPanicError → 503 SERVICE_UNAVAILABLE | Unit | `result.status === 503` |
| 11.14 | PrismaClientUnknownRequestError → 503 SERVICE_UNAVAILABLE | Unit | `result.code === "SERVICE_UNAVAILABLE"` |
| 11.15 | PrismaClientValidationError → null (fall-through to 500) | Unit | `mapPrismaError()` returns null |
| 11.16 | Unrecognised error code → null | Unit | P9999 returns null |
| 11.17 | Non-Prisma plain Error → null | Unit | `new Error()` returns null |
| 11.18 | Non-Error values → null | Unit | null, string, number all return null |
| 11.19 | P2002 through real HTTP → 409 | Integration | Supertest request returns 409 with CONFLICT code |
| 11.20 | P2025 through real HTTP → 404 | Integration | Supertest request returns 404 with NOT_FOUND code |
| 11.21 | P1001 (init error) through real HTTP → 503 | Integration | Supertest request returns 503 |
| 11.22 | Unexpected error through real HTTP → 500 | Integration | Generic 500 INTERNAL_ERROR |
| 11.23 | No SQL or stack trace in any error response | Integration | Serialized body contains no SQL keywords or stack frames |

---

### AC12 — Prisma client disconnects during graceful shutdown

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 12.1 | prisma.$disconnect is called on SIGTERM | Unit | `$disconnect` mock is called once after close callback fires |
| 12.2 | process.exit(0) fires after $disconnect resolves | Unit | `exitSpy` called with 0 after `closeCallback()` resolves |
| 12.3 | Shutdown works without prisma (backward compat) | Unit | `process.exit(0)` still fires when prisma is not provided |
| 12.4 | Logger logs Prisma disconnect completion | Unit | `logger.info` called with "Prisma" message after disconnect |
| 12.5 | Disconnect failure is logged but exit still fires | Unit | `logger.error` called; `process.exit(0)` still fired |
| 12.6 | prisma.$disconnect called only once per shutdown | Unit | Mock called once even if two signals received |

---

### AC13 — Seed creates expected records; second run creates no duplicates; production refused; missing vars fail

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 13.1 | Seed refuses when NODE_ENV=production | Unit | `process.exit(1)` called before any DB operation |
| 13.2 | Seed logs a clear message when refusing production | Unit | `console.error` called with "production" in message |
| 13.3 | Seed refuses when SEED_ADMIN_EMAIL is missing | Unit | `process.exit(1)` called; missing var named in message |
| 13.4 | Seed refuses when SEED_ADMIN_PASSWORD is missing | Unit | `process.exit(1)` called |
| 13.5 | Seed refuses when SEED_HR_EMAIL is missing | Unit | `process.exit(1)` called |
| 13.6 | Seed refuses when SEED_HR_PASSWORD is missing | Unit | `process.exit(1)` called |
| 13.7 | Seed refuses when multiple SEED_* vars are missing | Unit | All missing vars named in error message |
| 13.8 | Seed creates 2 users | Integration | `prisma.user.count()` returns 2 after seed |
| 13.9 | Seed creates 4 departments | Integration | `prisma.department.count()` returns 4 after seed |
| 13.10 | Seed creates 12 employees | Integration | `prisma.employee.count()` returns 12 after seed |
| 13.11 | Admin user has role ADMIN | Integration | User with admin email has `role === 'ADMIN'` |
| 13.12 | HR user has role HR | Integration | User with HR email has `role === 'HR'` |
| 13.13 | Passwords are stored as bcrypt hashes | Integration | `bcrypt.compare(plaintext, hash)` returns true |
| 13.14 | Second seed run creates no duplicates | Integration | Counts remain 2/4/12 after running seed twice |
| 13.15 | Emails are stored as lowercase | Integration | Seeded user emails match lowercase of SEED_* vars |

---

### AC14 — Integration tests run against _test DB; data resets between tests; no cross-test leakage

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 14.1 | resetDb clears users table | Integration | `prisma.user.count()` returns 0 after resetDb |
| 14.2 | resetDb clears departments table | Integration | `prisma.department.count()` returns 0 after resetDb |
| 14.3 | resetDb clears employees table | Integration | `prisma.employee.count()` returns 0 after resetDb |
| 14.4 | resetDb clears audit_logs table | Integration | `prisma.auditLog.count()` returns 0 after resetDb |
| 14.5 | Records created in one test are absent in the next | Integration | Record count is 0 after beforeEach(resetDb) |

---

### AC2 — Schema constraints: tables, enums, FKs, unique constraints, indexes exist

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 2.1 | Duplicate users.email is rejected | Integration | Prisma throws P2002 on second user with same email |
| 2.2 | Duplicate users.email (different case) is rejected | Integration | Same email in different case violates unique constraint |
| 2.3 | Uppercase email in users is rejected by CHECK | Integration | Prisma throws on inserting user with uppercase email |
| 2.4 | Duplicate employees.email is rejected | Integration | Prisma throws P2002 |
| 2.5 | Uppercase email in employees is rejected by CHECK | Integration | Prisma throws on inserting employee with uppercase email |
| 2.6 | Duplicate employees.employeeCode is rejected | Integration | Prisma throws P2002 |
| 2.7 | Duplicate departments.name is rejected | Integration | Prisma throws P2002 |
| 2.8 | Employee with unknown departmentId fails | Integration | Prisma throws P2003 (FK violation) |
| 2.9 | Deleting a department with employees fails | Integration | Prisma throws (Restrict FK) |
| 2.10 | Deleting a user with audit logs fails | Integration | Prisma throws (Restrict FK) |
| 2.11 | User status defaults to ACTIVE | Integration | Created user has `status === 'ACTIVE'` without explicit value |
| 2.12 | Employee status defaults to ACTIVE | Integration | Created employee has `status === 'ACTIVE'` without explicit value |
| 2.13 | createdAt is set automatically | Integration | Created record has `createdAt` as a Date |
| 2.14 | updatedAt changes on update | Integration | `updatedAt` after update is later than original `updatedAt` |

---

### AC1 / AC15 — Migration deploys cleanly; lint and format pass

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 1.1 | globalSetup applies migrations to test DB without error | Integration | `prisma migrate deploy` exits 0 in globalSetup |
| 15.1 | npm run lint passes | CI | ESLint exits 0 on all source and test files |
| 15.2 | npm run format:check passes | CI | Prettier check exits 0 |
| 15.3 | npm test passes after db:test:setup | CI | All test suites exit 0 |
