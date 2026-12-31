# Test Cases: Feature 10 — Audit Logging

Source of truth: `.claude/specs/backend/10-audit-logging.md`,
plus the approved clarifications below
Plan: `.claude/plans/backend/10-audit-logging.md`

Status: the original cases were written before implementation; AL-170 to AL-191
were added from code review. Results are reported by the test run and are not
recorded in this document.

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.
Regenerate the client and apply the Feature 10 migration before testing.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
npm run db:generate
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 10 only
npx vitest run tests/unit/auditService tests/integration/audit
```

All data is synthetic and `resetDb()` runs before each database test.

## Approved clarifications (treated as part of the spec)

**Schema.** `AuditLog` gains `outcome` (enum `SUCCESS`/`FAILURE`, default
`SUCCESS`) and `metadata` (Json, nullable); `entityId` becomes nullable. The
actor column stays `userId` and the API exposes it as `actorId`. No `ipAddress`,
`userAgent` or `requestId` columns.

**Actions.** `USER_CREATED`, `USER_UPDATED`, `USER_ROLE_UPDATED`,
`USER_ACTIVATED`, `USER_DEACTIVATED`, `DEPARTMENT_CREATED`,
`DEPARTMENT_UPDATED`, `DEPARTMENT_ACTIVATED`, `DEPARTMENT_DEACTIVATED`,
`EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_ACTIVATED`,
`EMPLOYEE_DEACTIVATED`, `EMPLOYEE_DEPARTMENT_REASSIGNED`, `LOGIN_SUCCESS`,
`LOGIN_FAILED`, `LOGOUT`, `REFRESH_TOKEN_REUSE`.
Entity types: `USER`, `DEPARTMENT`, `EMPLOYEE`.

**Events.**

| Event | actorId | entityId | outcome | Recorded when |
|---|---|---|---|---|
| `LOGIN_SUCCESS` | user | user | SUCCESS | a session is issued |
| `LOGIN_FAILED` | null | null | FAILURE | unknown email, wrong password, inactive account; no email stored |
| `LOGOUT` | token owner | token owner | SUCCESS | an active session is actually revoked |
| `REFRESH_TOKEN_REUSE` | null | token owner | FAILURE | the unexpired token had already been rotated (`replacedById` set); a concurrent double refresh records exactly one |
| Business events | requester | affected record | SUCCESS | the change is applied |

Successful refresh, reads, no-op changes and rejected business requests
(400/401/403/404/409) record nothing. A role change plus name/email change
records `USER_ROLE_UPDATED` and `USER_UPDATED`; a department change plus other
employee fields records `EMPLOYEE_DEPARTMENT_REASSIGNED` and `EMPLOYEE_UPDATED`.

**Metadata** (allowlist; never names, emails, phones, passwords, hashes, tokens):
`{ changedFields: [...] }` for `*_UPDATED` (fields that really changed, excluding
`role` and `departmentId`; order not significant), `{ role: { from, to } }`,
`{ departmentId: { from, to } }`; null for every other event.

**Service.** `src/services/audit.service.js` exports
`recordAuditEvent(event, client)`; `outcome` defaults to `SUCCESS`, `client` to
the app Prisma client. It trims and upper-cases `action` and `entityType`, drops
metadata keys outside the allowlist, keeps only known names in `changedFields`
(`name`, `email`, `description`, `firstName`, `lastName`, `phone`,
`designation`, `dateOfJoining`) and stores empty metadata as null.

**Failures.** Business mutations and login success write the audit record in the
same transaction: failure means full rollback and 500. A failed login answers 500
instead of 401. Logout and token reuse revoke first, then audit: failure means 500
with the session still revoked (logout still clears cookies). 500 responses leak
nothing.

**Retrieval.** `GET /api/v1/audit-logs`, ADMIN only. `page` (default 1), `limit`
(default 10, max 100), `actorId` (UUID), `action`, `entityType`, `entityId`
(UUID), `outcome`, `from`/`to` (`YYYY-MM-DD`, inclusive whole UTC days,
`from > to` is 400). Unknown parameters are ignored. Order: `createdAt`
descending, then `id` ascending. No write routes: POST/PUT/PATCH/DELETE give 404.

**Later approvals.**

- A login rejected with 400 or 429 records nothing.
- Logging out an expired but unrevoked refresh token records nothing.
- The `action` and `entityType` filters ignore letter case; an unknown value
  returns 200 with an empty list.
- OpenAPI documentation is deferred to Feature 11.

**Code review findings.**

- A user creation racing an email change of its actor to the same address must
  not fail with a server error: the create returns 201, the change 409.
- The error log line of a failed audit write carries the request id, `action`,
  `entityType`, `actorId`, `entityId`, `outcome`, the error name and the error
  code when present. It carries no email, password, token, hash, metadata or raw
  error message.

## Files

| Key | File (under `application/backend/tests/`) | Tests |
|---|---|---|
| UNIT | `unit/auditService.test.js` | 17 |
| SVC | `integration/auditService.test.js` | 2 |
| SCH | `integration/auditSchema.test.js` | 5 |
| AUTH | `integration/auditAuthEvents.test.js` | 28 |
| USER | `integration/auditUserEvents.test.js` | 28 |
| DEPT | `integration/auditDepartmentEvents.test.js` | 23 |
| EMP | `integration/auditEmployeeEvents.test.js` | 33 |
| SAFE | `integration/auditSensitiveData.test.js` | 3 |
| FAIL | `integration/auditFailures.test.js` | 25 |
| CONC | `integration/auditConcurrency.test.js` | 21 |
| READ | `integration/auditRetrieval.test.js` | 65 |
| ACC | `integration/auditAccess.test.js` | 21 |
| RACE | `integration/auditCreateUserRace.test.js` | 2 |
| LOG | `integration/auditFailureLogging.test.js` | 6 |
| REV | `integration/auditReviewDecisions.test.js` | 16 |

Total: 295 (17 unit, 278 integration). Helper: `helpers/auditApi.js`.

## Test cases

### Schema (SCH)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-01 | Outcome omitted and `FAILURE` | Defaults to `SUCCESS`; `FAILURE` kept | AC2 |
| AL-02 | Outcome column type | Required enum of exactly `SUCCESS`, `FAILURE` | AC2 |
| AL-03 | Metadata | Optional `jsonb` | AC2 |
| AL-04 | No actor, no entity id | Accepted | AC3 |
| AL-05 | Column list | Exactly the approved columns | AC4 |

### Audit service (UNIT, SVC)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-10 | Client passed in | Written through it, with `userId` = `actorId` | AC2, AC8 |
| AL-11 | No client | App Prisma client used | AC1 |
| AL-12 | Outcome omitted / `FAILURE` | `SUCCESS` / `FAILURE` | AC2 |
| AL-13 | Padded, mixed-case identifiers | Trimmed, upper-cased | AC1 |
| AL-14 | Null actor and entity id | Accepted | AC3 |
| AL-15 | Allowlisted metadata | Kept | AC4 |
| AL-16 | Keys outside the allowlist | Dropped | AC4 |
| AL-17 | Unknown `changedFields` entries | Dropped | AC4 |
| AL-18 | Extra keys inside `role`, `departmentId` | Only `from`, `to` kept | AC4 |
| AL-19 | Empty or fully disallowed metadata | Stored as null | AC4 |
| AL-20 | Persistence error | Propagated to the caller | AC9 |
| AL-21 | Real database write | Columns, metadata and timestamp correct | AC2 |
| AL-22 | Transaction client | Rolls back and commits with the transaction | AC8 |

### Authentication events (AUTH)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-30 | Successful login | One `LOGIN_SUCCESS` with current timestamp | AC1, AC2 |
| AL-31 | Two logins | Two events | AC1 |
| AL-32 | Unknown email, wrong password, inactive account | Anonymous `LOGIN_FAILED`; no email or password stored | AC3, AC4 |
| AL-33 | Three failures | Three events | AC1 |
| AL-34 | Deactivated while logging in | Only `LOGIN_FAILED` | AC2 |
| AL-35 | Logout | `LOGOUT` for the owner | AC1, AC2 |
| AL-36 | No cookie, unknown token, already revoked | Nothing | AC1 |
| AL-37 | Logout twice | One event | AC1 |
| AL-38 | Logout with a rotated token, session still active | One `LOGOUT` | AC1 |
| AL-39 | Two simultaneous logouts | One event | AC1 |
| AL-40 | Rotated token replayed | Anonymous `REFRESH_TOKEN_REUSE` naming the owner; family revoked | AC1, AC3 |
| AL-41 | Replayed twice | Two events | AC1 |
| AL-42 | Rotated token replayed after logout | Recorded | AC1 |
| AL-43 | Successful refresh, current user | Nothing | AC1 |
| AL-44 | No cookie, unknown, expired rotated, revoked by logout or deactivation, inactive user | No reuse event | AC1 |
| AL-45 | Successor revoked by reuse detection is presented | No second event | AC1 |
| AL-46 | Concurrent double refresh | 200 and 401, one event | AC1 |
| AL-47 | Another rotation commits mid-refresh | One event | AC1 |
| AL-48 | Revocation without rotation commits mid-refresh | Nothing | AC1 |

### User events (USER)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-50 | Create | `USER_CREATED`, null metadata | AC1, AC2 |
| AL-51 | Name, email, both | `USER_UPDATED` with those `changedFields` | AC1, AC4 |
| AL-52 | Changed and unchanged values together | Only changed fields listed | AC2 |
| AL-53 | Role only, both directions | Only `USER_ROLE_UPDATED` with from/to | AC1, AC2 |
| AL-54 | Role with name and email | Both events | AC1 |
| AL-55 | Deactivate, activate | Matching event | AC1, AC2 |
| AL-56 | Another administrator acts | Actor is the requester | AC2 |
| AL-57 | Self-demotion | Recorded | AC2 |
| AL-58 | No-op updates and status | Nothing | AC1 |
| AL-59 | 400, 401, 403, 404, 409 | Nothing | AC1 |
| AL-60 | Read requests | Nothing | AC1 |

### Department events (DEPT)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-65 | Create | `DEPARTMENT_CREATED` | AC1, AC2 |
| AL-66 | Name, case-only name, description, cleared description, both, one of two | `DEPARTMENT_UPDATED` with changed fields | AC1, AC4 |
| AL-67 | Deactivate, activate | Matching event | AC1, AC2 |
| AL-68 | No-ops, including trimming and empty description | Nothing | AC1 |
| AL-69 | 400, 401, 403, 404, 409 | Nothing | AC1 |

### Employee events (EMP)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-75 | Create by HR | `EMPLOYEE_CREATED`, actor HR | AC1, AC2 |
| AL-76 | Each updatable field, cleared phone | `EMPLOYEE_UPDATED` naming it | AC1, AC4 |
| AL-77 | Everything resent, two values changed | Only those listed | AC2 |
| AL-78 | Department only | Only `EMPLOYEE_DEPARTMENT_REASSIGNED` with from/to | AC1, AC2 |
| AL-79 | Department and fields | Both; `changedFields` excludes `departmentId` | AC1 |
| AL-80 | Current department resent (other case) | No reassignment | AC1 |
| AL-81 | Deactivate, activate | Matching event | AC1, AC2 |
| AL-82 | No-ops | Nothing | AC1 |
| AL-83 | 400, 401, 404, 409, including partly valid updates | Nothing | AC1 |

### Sensitive data (SAFE)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-90 | Every operation once, all 18 actions | No name, email, phone, password, hash or token in any row | AC4, AC10 |
| AL-91 | Metadata shape | One allowlisted key on change events, null elsewhere | AC4 |
| AL-92 | API response after the same operations | No sensitive value | AC4, AC5 |

### Persistence failures (FAIL)

A temporary `BEFORE INSERT` trigger on `audit_logs` simulates the failure. It is
dropped before and after each test and disarms itself after 60 seconds if a run is
killed. Vitest runs files one at a time (`fileParallelism: false`).

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-100 | Each of 14 business mutations | Safe 500; all tables unchanged, including sessions; succeeds after repair | AC8, AC9 |
| AL-101 | One of two events fails | Neither event nor change persists | AC8 |
| AL-102 | Login success | 500, no token row, no cookies | AC8, AC9 |
| AL-103 | Each failed-login reason | 500, not 401 | AC9 |
| AL-104 | Logout | 500, session revoked, cookies cleared | AC9 |
| AL-105 | Token reuse | 500, family revoked | AC9 |
| AL-106 | Requests that record nothing | Behave normally | AC9 |

### Concurrency (CONC)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-120 | Two identical status changes (3 entities, both directions) | One event | AC1, AC8 |
| AL-121 | Two identical updates | One event | AC1, AC8 |
| AL-122 | Two identical reassignments | One event | AC1, AC8 |
| AL-123 | Two different reassignments | Two events forming a from/to chain | AC2, AC8 |
| AL-124 | Two updates of different fields | Each event lists its own field | AC2 |
| AL-125 | Duplicate creations | 201 and 409, one event | AC1 |
| AL-126 | Different records in parallel | One event each | AC1 |
| AL-127 | Two administrators change each other's email | Both succeed, two events | AC1, AC8 |

### Retrieval (READ)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-140 | Envelope and item | Exact body and default `meta` | AC5 |
| AL-141 | Null fields | Returned as null; only approved keys | AC3, AC5 |
| AL-142 | No records | `[]`, `total` 0, `totalPages` 0 | AC5 |
| AL-143 | Ordering | `createdAt` desc, `id` asc | AC5 |
| AL-144 | Default, later, partial, past-end pages, custom limit | Correct slice and `meta` | AC5 |
| AL-145 | Equal timestamps across pages | No repeats or gaps | AC5 |
| AL-146 | 150 records, `limit=100` | Two pages | AC5 |
| AL-147 | Each filter | Matching rows and total | AC5 |
| AL-148 | Combined and non-matching filters | Intersection | AC5 |
| AL-149 | Filter with pagination | `meta` follows the filter | AC5 |
| AL-150 | Date bounds to the millisecond | Inclusive UTC days | AC5 |
| AL-151 | Invalid values | 400 on `query.<name>` | AC5 |
| AL-152 | `from` later than `to` | 400 on `query.from` | AC5 |
| AL-153 | Repeated parameters | 400 | AC5 |
| AL-154 | Unknown parameters | Ignored | AC5 |
| AL-155 | Event from a real request | Retrievable with all filters | AC1, AC5 |
| AL-156 | Reading logs | Nothing changes or is recorded | AC1, AC7 |

### Access and immutability (ACC)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-160 | No, tampered, expired session; refresh cookie only; deactivated admin | 401 | AC6 |
| AL-161 | Unauthenticated, including invalid query | 401, no details | AC6 |
| AL-162 | HR, including invalid query | 403, no details | AC6 |
| AL-163 | Active ADMIN | 200 | AC6 |
| AL-164 | Admin demoted after sign-in | 403 | AC6 |
| AL-165 | POST/PUT/PATCH/DELETE on collection and record | 404, records unchanged | AC7 |

### Create versus email change (RACE)

The create is held between its user insert and its audit insert by a lock on
`audit_logs`, and the email change is started behind it.

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-170 | Another administrator moves the creator to the new user's email | 201 and 409, one `USER_CREATED`, email unchanged | AC1, AC8 |
| AL-171 | The only administrator moves their own email to it | 201 and 409, one `USER_CREATED`, email unchanged | AC1, AC8 |

### Failure log content (LOG)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-175 | Lost `LOGOUT` | Line identifies the event; no sensitive value | AC4, AC9 |
| AL-176 | Lost `REFRESH_TOKEN_REUSE` | `actorId` null, `entityId` owner, `FAILURE`; no token or hash | AC4, AC9 |
| AL-177 | Lost `LOGIN_FAILED` | `actorId` and `entityId` null; no credentials | AC4, AC9 |
| AL-178 | Lost `LOGIN_SUCCESS` | Identifies the user by id only | AC4, AC9 |
| AL-179 | Lost `USER_ROLE_UPDATED` | Actor and target ids; no metadata | AC4, AC9 |
| AL-180 | Database error with a code | `errorCode` logged, raw message not | AC9 |

### Review decisions (REV)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AL-185 | Login rejected with 400 (6 causes) | Nothing recorded | AC1 |
| AL-186 | Login rejected with 429 | Nothing recorded | AC1 |
| AL-187 | Logout with an expired, unrevoked token | 200, cookies cleared, nothing recorded | AC1 |
| AL-188 | `action`, `entityType` in another letter case | Matching records | AC5 |
| AL-189 | Unknown `action` or `entityType` | 200, empty list | AC5 |
| AL-190 | Double refresh, audit write fails | 200 and safe 500; family revoked | AC9 |
| AL-191 | Claim lost to a committing rotation, audit write fails | Safe 500; family revoked | AC9 |

## Coverage by acceptance criterion

| Criterion | Cases |
|---|---|
| AC1 | AL-11, AL-13, AL-30 to AL-60, AL-65 to AL-83, AL-120 to AL-127, AL-170, AL-171, AL-185 to AL-187 |
| AC2 | AL-01 to AL-03, AL-10, AL-12, AL-21, AL-30, AL-52, AL-53, AL-56, AL-57, AL-77, AL-78, AL-123 |
| AC3 | AL-04, AL-14, AL-32, AL-40, AL-141 |
| AC4 | AL-05, AL-15 to AL-19, AL-32, AL-51, AL-66, AL-76, AL-90 to AL-92, AL-175 to AL-179 |
| AC5 | AL-92, AL-140 to AL-155, AL-188, AL-189 |
| AC6 | AL-160 to AL-164 |
| AC7 | AL-156, AL-165 |
| AC8 | AL-10, AL-22, AL-100 to AL-102, AL-120 to AL-123, AL-127, AL-170, AL-171 |
| AC9 | AL-20, AL-100, AL-102 to AL-106, AL-175 to AL-180, AL-190, AL-191 |
| AC10 | This suite as a whole |

## Assumptions the implementation must meet

- A 500 carries `error.code` `INTERNAL_ERROR`, even where the database error
  alone would map to another status.
- The failure log line is at error level, separate from the request-completion
  line, and uses the keys `requestId`, `action`, `entityType`, `actorId`,
  `entityId`, `outcome`, `errorName` and `errorCode`. A null `actorId` or
  `entityId` is logged as null, not omitted.
- The service writes with `client.auditLog.create` or `createMany`.
- Following existing list endpoints: repeated parameters and year `0000` give 400,
  `from > to` is reported on `query.from`, and authorization runs before
  validation.
- The new migration must use unqualified object names, because
  `departmentsSchema.test.js` replays later migrations in a throwaway schema.

## Not covered and open points

- Behaviour not defined: empty strings for the `action` and `entityType`
  filters; lower-case `outcome`; the stored form of metadata whose
  `changedFields` are all unknown; the return value of `recordAuditEvent`.
- A database outage during an audit write is not simulated separately from a
  rejected insert.
- Index choice, query counts and performance are not tested.
- OpenAPI documentation is deferred to Feature 11 and is not tested here.
