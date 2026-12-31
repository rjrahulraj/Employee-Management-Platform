# Test Cases: Feature 06 — Department Management

Source of truth: `.claude/specs/backend/06-department-management.md`, plus the
approved decisions listed below
Plan: `.claude/plans/backend/06-department-management.md`

Status: the feature is implemented and these tests are expected to pass. D-01 to
D-45 were written before implementation. D-46 to D-49 are regression cases added
after code review, each written and seen to fail before its fix (D-47, the emoji
acceptance case, is a guard that passed both before and after).

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 06 only
npx vitest run tests/integration/departments tests/unit/departmentValidator

# Seed cases for Feature 06 (D-48, D-49)
npx vitest run tests/integration/seed.test.js
```

The migration step is listed explicitly because the installed Vitest (2.1.9)
does not read `test.projects`, so the `globalSetup` declared there does not run.

All data is synthetic and `resetDb()` runs before each database test. The
migration replay test creates a temporary schema inside a transaction that is
always rolled back, so the database user needs permission to create schemas. The
race tests take short table and row locks and need a database that no other
process is using.

## Files

| Key | File (under `application/backend/tests/`) |
|---|---|
| VAL | `unit/departmentValidator.test.js` |
| SCH | `integration/departmentsSchema.test.js` |
| ACC | `integration/departmentsAccess.test.js` |
| CRE | `integration/departmentsCreate.test.js` |
| READ | `integration/departmentsRead.test.js` |
| UPD | `integration/departmentsUpdate.test.js` |
| STAT | `integration/departmentsStatus.test.js` |
| GRD | `integration/departmentsAssignmentGuard.test.js` |
| NRACE | `integration/departmentsNameRace.test.js` |
| DRACE | `integration/departmentsDeactivationRace.test.js` |
| SEED | `integration/seed.test.js` (department letter-case cases) |

Shared helper: `helpers/departmentsApi.js`.

## Names the implementation must provide

| Item | Name |
|---|---|
| Prisma field | `Department.isActive Boolean @default(true) @map("is_active")` |
| Unique index | `departments_name_lower_key` on `lower(name)`, raw SQL migration |
| Guard | `assertDepartmentAssignable(tx, departmentId)` exported by `src/services/department.service.js` |
| Validator exports (`src/validators/department.validator.js`) | `createDepartmentSchema`, `updateDepartmentSchema`, `updateDepartmentStatusSchema`, `listDepartmentsQuerySchema`, `departmentIdParamsSchema` |

The validator export names are not part of an approved decision. They follow the
Feature 05 convention.

## Test cases

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-01 | Active ADMIN calls each of the five endpoints | 200, or 201 for create | AC1, AC2, AC3, FR7 | ACC |
| D-02 | HR lists and retrieves | 200 | AC3, FR8 | ACC, READ |
| D-03 | HR creates, updates or changes status, including with invalid input | 403 `FORBIDDEN`, no details, no change | AC2, FR7, AC10 | ACC |
| D-04 | No session, tampered token, refresh cookie only, deactivated ADMIN or HR | 401 `UNAUTHENTICATED`, no change | AC1 | ACC |
| D-05 | POST or PATCH without the CSRF header | 403, no change | AC1, approved | ACC |
| D-06 | `DELETE /departments/:id` | 404, department kept | Spec 7, 11 | ACC |
| D-07 | Create with name and description | 201, exactly the six fields, active, matches the database | FR1, FR10, AC2, AC9 | CRE |
| D-08 | Surrounding whitespace; casing and internal spaces | Trimmed; casing and internal spaces kept | Spec 7, 9 | CRE, UPD, VAL |
| D-09 | Description omitted, `""`, whitespace or `null` on create | Stored and returned as `null` | Spec 7, approved | CRE, VAL |
| D-10 | Name of 1 and 100 characters; description of 500; same inside whitespace | Accepted | Spec 9 (long names), approved | CRE, UPD, VAL |
| D-11 | Name missing, empty, whitespace, 101 characters, wrong type, NUL | 400 `VALIDATION_ERROR`, nothing created | Spec 8, 9, AC10 | CRE, VAL |
| D-12 | Description of 501 characters, wrong type, NUL | 400, nothing created | Spec 8, approved | CRE, VAL |
| D-13 | Create with `isActive`, `id`, timestamps, `employees` or unknown field; array or missing body | 400, nothing created | Spec 8, approved | CRE, VAL |
| D-14 | Duplicate name: exact, other case, whitespace, non-ASCII case, inactive owner | 409 `CONFLICT`, one row, no database internals | FR1, FR6, AC4, spec 9 | CRE |
| D-15 | Names differing only in internal spacing, or containing `_` or `%` next to a look-alike | 201 | FR6, approved | CRE |
| D-16 | Database alone: case-variant insert and rename; own-name case change | Rejected (`P2002`); own-name change allowed | FR6, AC4, plan 6 | SCH |
| D-17 | `is_active` default: Prisma, raw SQL, rows created before the migration | `true` | FR5, approved | SCH |
| D-18 | Index `departments_name_lower_key` | Exists, unique, on `lower(name)` | FR6, approved | SCH |
| D-19 | Concurrent creation of one name, identical or differing in case and whitespace | Exactly one 201, the rest 409, one row | FR6, AC4, spec 9 | NRACE |
| D-20 | Two departments concurrently renamed to one name | One 200, one 409 | FR6, AC4 | NRACE |
| D-21 | List: no data, defaults, page walk, limit 100, page past the end | 200, `meta` `{page, limit, total, totalPages}` | FR2, AC5 | READ |
| D-22 | Invalid or repeated `page`, `limit`, `search`; NUL in `search` | 400 | AC5, spec 8, 9 | READ, VAL |
| D-23 | Order by `createdAt` descending, then `id` ascending | As specified, stable across pages | FR2, approved | READ |
| D-24 | Search: partial, any case, name only, paginated, no match | Filtered result and matching `total` | FR2, AC5 | READ |
| D-25 | Search for `%`, `_`, backslash | Matched literally | AC5, approved | READ |
| D-26 | `isActive` filter `true`, `false`, absent, with search and paging | Filtered result | AC5 | READ, VAL |
| D-27 | `isActive` as `TRUE`, `1`, `0`, `yes`, empty, repeated | 400 | Spec 8, 9, approved | READ, VAL |
| D-28 | Get active and inactive departments, as ADMIN and HR | 200, exact fields, no employee data | FR3, FR10, AC3, AC6, AC9 | READ |
| D-29 | Unknown id (get, update, status); malformed id | 404 `NOT_FOUND`; 400 | AC6, spec 8, 9 | READ, UPD, STAT, VAL |
| D-30 | Update name, description or both | 200, only those change, `updatedAt` moves | FR4, AC2, AC6 | UPD |
| D-31 | Clear the description with `""`, whitespace or `null` | `null` | FR4, approved | UPD, VAL |
| D-32 | Change only the letter case of own name; resend own name | 200 | FR4, AC4, approved | UPD |
| D-33 | Update to another department's name (case, whitespace, inactive) | 409, nothing applied | FR6, AC4 | UPD |
| D-34 | Update with empty body, invalid values or unsupported fields | 400, nothing applied | Spec 8, approved | UPD, VAL |
| D-35 | Deactivate with no employees, only INACTIVE ones, or ACTIVE ones elsewhere | 200, inactive, employees untouched | FR5, FR9, AC7 | STAT |
| D-36 | Deactivate with any ACTIVE employee | 409, unchanged | FR9, AC7, spec 9 | STAT |
| D-37 | Deactivate after the last ACTIVE employee becomes inactive | 200 | FR9, AC7 | STAT |
| D-38 | Reactivate | 200, active | FR5, spec 7, 9 | STAT |
| D-39 | Set the current status again | 200, row and `updatedAt` unchanged | FR5, approved | STAT |
| D-40 | Invalid status body | 400, unchanged | Spec 8, approved | STAT, VAL |
| D-41 | Guard: active, missing, inactive, after deactivation and reactivation | Resolves; 404; 409; follows current state | AC8, spec 7 | GRD |
| D-42 | Two guard calls on one department | The second does not block | AC8, approved (`FOR SHARE`) | GRD |
| D-43 | Guard held open, employee inserted before or after deactivation starts | Deactivation waits, then 409 | FR9, AC7, AC8, plan 6 | DRACE |
| D-44 | Deactivation in flight, then a guard call | Guard waits, then 409; no employee added | AC8, plan 6, approved (`FOR UPDATE`) | DRACE |
| D-45 | Repeated unforced deactivation and assignment | Exactly one succeeds; invariant holds | AC7, AC8 | DRACE |
| D-46 | Lone or reversed UTF-16 surrogate in name or description (create, update) or in `search` | 400 `VALIDATION_ERROR`, nothing created or changed | Spec 8, AC10 | CRE, UPD, VAL |
| D-47 | Emoji (valid surrogate pairs) in name, description or `search` | Accepted and stored as sent | Spec 8 | CRE, UPD, VAL |
| D-48 | Re-run the seed after a case-only rename of a seeded department | Succeeds, no duplicate, row not overwritten | Spec 7, FR6, AC4 | SEED |
| D-49 | Seed when a differently cased seed department already exists | Succeeds, no duplicate, row not overwritten, seed employees use it | Spec 7, FR6, AC4 | SEED |

## Coverage by requirement

| Requirement | Cases |
|---|---|
| FR1 | D-07 to D-15 |
| FR2 | D-21 to D-27 |
| FR3 | D-28, D-29 |
| FR4 | D-30 to D-34 |
| FR5 | D-17, D-35, D-38, D-39, D-40 |
| FR6 | D-14 to D-16, D-18 to D-20, D-33, D-48, D-49 |
| FR7 | D-01, D-03 |
| FR8 | D-02, D-04 |
| FR9 | D-35 to D-37, D-43 |
| FR10 | D-07, D-14, D-28 |
| AC1 | D-04, D-05 |
| AC2 | D-01, D-07, D-30, D-35 |
| AC3 | D-02, D-28 |
| AC4 | D-14 to D-16, D-19, D-20, D-33, D-48, D-49 |
| AC5 | D-21 to D-27 |
| AC6 | D-28 to D-30 |
| AC7 | D-35 to D-37, D-43 |
| AC8 | D-41 to D-45 |
| AC9 | D-07, D-28 |
| AC10 | This suite as a whole |

| Spec section 9 edge case | Cases |
|---|---|
| Duplicate names with different casing | D-14, D-16, D-33 |
| Leading and trailing whitespace | D-08, D-14 |
| Empty or excessively long names | D-10, D-11 |
| Non-existent department ID | D-29 |
| Invalid pagination or status filter | D-22, D-27 |
| Deactivation with active assignments | D-36, D-43 |
| Reactivation | D-38 |
| Concurrent creation with the same name | D-19 |

## Approved decisions not stated in the spec

- `isActive` column and `departments_name_lower_key` index.
- Field limits, NUL rejection, `""`, whitespace or `null` clearing the
  description, and strict request bodies.
- CSRF protection on POST and PATCH.
- List order, literal LIKE characters, and `isActive` accepting only `true` or
  `false`.
- Setting the current status again is a no-op.
- Only ACTIVE employees block deactivation.
- `FOR UPDATE` on deactivation; the `assertDepartmentAssignable` guard with
  `FOR SHARE`.

## Not covered

- Employee endpoints (Feature 07), audit logging and OpenAPI documentation.
- Behaviour not defined: success and error message text, unknown query
  parameters, empty `search`, `page` or `limit`, surrounding spaces or a maximum
  length for `search`, updating the name or description of an inactive
  department, and upper-case UUIDs.
- The migration when the database already holds names that differ only in case.
- D-22 NUL in `search` follows the Feature 05 behaviour.
- D-46 for `search` is checked at schema level only. The query parser turns
  invalid percent-encoded bytes into U+FFFD, so HTTP cannot deliver a lone
  surrogate.
