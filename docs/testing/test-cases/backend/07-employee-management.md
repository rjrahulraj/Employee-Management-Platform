# Test Cases: Feature 07 — Employee Management

Source of truth: `.claude/specs/backend/07-employee-management.md`, plus the
approved decisions listed below
Plan: `.claude/plans/backend/07-employee-management.md`

Status: written before implementation. Last full backend run: 1839 passed,
0 failed.

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 07 only
npx vitest run tests/integration/employees tests/unit/employeeValidator
```

The migration step is listed explicitly because the installed Vitest does not
read `test.projects`, so the `globalSetup` declared there does not run. All data
is synthetic and `resetDb()` runs before each database test. The race tests take
short table and row locks and need a database that no other process is using.

## Files

| Key | File (under `application/backend/tests/`) |
|---|---|
| VAL | `unit/employeeValidator.test.js` |
| ACC | `integration/employeesAccess.test.js` |
| ROLE | `integration/employeesRoleGuard.test.js` |
| CRE | `integration/employeesCreate.test.js` |
| READ | `integration/employeesRead.test.js` |
| UPD | `integration/employeesUpdate.test.js` |
| STAT | `integration/employeesStatus.test.js` |
| URACE | `integration/employeesUniqueRace.test.js` |
| DRACE | `integration/employeesDepartmentRace.test.js` |
| LOG | `integration/employeesLogging.test.js` |

Shared helper: `helpers/employeesApi.js`.

## Names and assumptions the implementation must meet

- Validator exports in `src/validators/employee.validator.js`:
  `createEmployeeSchema`, `updateEmployeeSchema`,
  `updateEmployeeStatusSchema`, `listEmployeesQuerySchema`,
  `employeeIdParamsSchema`.
- Trimming, upper-casing of `employeeCode` and lower-casing of `email` happen in
  the schemas, following the existing validator convention.
- Routes use `authenticate` from `src/middleware/authenticate.js` (ROLE replaces
  it with a stub, because the database has no role other than ADMIN and HR).
- The service calls `assertDepartmentAssignable` inside its transaction, before
  the employee write (DRACE).

## Test cases

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| E-01 | Active ADMIN and HR call each of the five endpoints | 200, or 201 for create | AC1, FR9 | ACC |
| E-02 | No session, tampered or expired token, refresh cookie only, deactivated ADMIN or HR | 401, no change | AC1 | ACC |
| E-03 | Unauthenticated request with invalid input | 401, no details | AC1 | ACC |
| E-04 | A role other than ADMIN or HR, with valid or invalid input | 403, no details, no change | AC1, FR9 | ROLE |
| E-05 | POST or PATCH without the CSRF header | 403, no change | AC1 | ACC |
| E-06 | `DELETE /employees/:id` | 404, record kept | AC9 | ACC |
| E-07 | Create with valid data | 201, exact fields with department summary, `status` ACTIVE, date stored unshifted | AC2, AC5, AC10, FR1, FR5, FR12 | CRE |
| E-08 | Creation makes no User account | Users unchanged | Spec 7 | CRE |
| E-09 | Trimming, code upper-cased, email lower-cased | Stored and returned normalized | AC2, FR1, FR8 | CRE, UPD, VAL |
| E-10 | Phone omitted or `null`; 7 to 15 digits with or without `+` | Accepted | AC2, FR1 | CRE, VAL |
| E-11 | Field length limits; non-ASCII text; leap day; past and future dates | Accepted | AC2, FR1 | CRE, VAL |
| E-12 | Missing required field | 400, nothing created | AC2, AC11, FR1 | CRE, VAL |
| E-13 | Invalid code, names, designation, email, phone, departmentId or date, including NUL and lone surrogates, a code too long once upper-cased, and year 0000 | 400 with field details, nothing created | AC11, FR1 | CRE, VAL |
| E-14 | Unsupported field on create; array, missing or malformed body | 400, nothing created | AC10, FR1 | CRE, VAL |
| E-15 | Duplicate code or email, any case or whitespace, also owned by an inactive employee | 409 naming the duplicated field, one row, no internals | AC3, FR8 | CRE |
| E-16 | Create with an unknown or inactive department | 404; 409 | AC7, FR10, FR11 | CRE |
| E-17 | List: empty, defaults, page walk, limit 100, page past the end | 200 with `meta` | AC4, FR2 | READ |
| E-18 | Invalid or repeated `page` or `limit` | 400 | AC4, AC11 | READ, VAL |
| E-19 | Order `createdAt` descending, then `id` ascending; each item has its own department; inactive included | As specified | AC4, AC5, FR2 | READ |
| E-20 | Get by id, including inactive employee and department | 200, exact fields | AC5, AC10, FR3, FR12 | READ |
| E-21 | Unknown employee id (get, update, status); malformed id | 404; 400 | AC5, AC11 | READ, UPD, STAT, VAL |
| E-22 | Update each permitted field, or several | 200, only those change, `updatedAt` moves | AC6, FR4 | UPD |
| E-23 | Clear phone with `null`; own email in another case; update an inactive employee | 200; stays inactive | AC6, FR4 | UPD |
| E-24 | Reassign to an active department | 200, new summary | AC7, FR6 | UPD |
| E-25 | Reassign to an unknown or inactive department | 404; 409; nothing applied | AC7, FR10, FR11 | UPD |
| E-26 | Resend the current, now inactive, department, also in upper case; edit other fields | 200 | AC6, AC7, FR6 | UPD |
| E-27 | Update to another employee's email | 409, nothing applied | AC3, FR8 | UPD |
| E-28 | `employeeCode` or any protected field; empty, array or missing body; invalid values | 400, nothing applied | AC6, AC10, AC11, FR4 | UPD, VAL |
| E-29 | Deactivate and reactivate, as ADMIN and HR | 200; all other data preserved | AC8, AC9, FR7 | STAT |
| E-30 | Repeat the current status | 200, row and `updatedAt` unchanged | AC8, FR7 | STAT |
| E-31 | Reactivate in an inactive department; reassign first, then reactivate | 409; then 200 | AC7, AC8, FR10 | STAT |
| E-32 | Invalid status body | 400, unchanged | AC11, FR7 | STAT, VAL |
| E-33 | Department can be deactivated once its last employee is inactive | 200 | AC8 | STAT |
| E-34 | Concurrent creation with one code or one email; concurrent update to one email | Exactly one succeeds, rest 409 | AC3, FR8 | URACE |
| E-35 | Create, reassign or reactivate in flight, then deactivation | Deactivation waits, then 409 | AC7, FR10 | DRACE |
| E-36 | Deactivation in flight, then create, reassign or reactivate | Request waits, then 409, no change | AC7, FR10, FR11 | DRACE |
| E-37 | Unforced repeats of E-35 and E-36 | Exactly one wins; no active employee in an inactive department | AC7, FR10 | DRACE |
| E-38 | Employee moved by another transaction while a status or PATCH request is in flight | 409; no active employee in an inactive department | AC7, FR6, FR10 | DRACE |
| E-39 | Logs of successful and rejected requests | No email or phone values | AC10 | LOG |

## Coverage by requirement

| Requirement | Cases |
|---|---|
| FR1 | E-07 to E-14 |
| FR2 | E-17 to E-19 |
| FR3 | E-20, E-21 |
| FR4 | E-22, E-23, E-28 |
| FR5 | E-07, E-16 |
| FR6 | E-24, E-26, E-38 |
| FR7 | E-29 to E-32 |
| FR8 | E-09, E-15, E-27, E-34 |
| FR9 | E-01, E-04 |
| FR10 | E-16, E-25, E-31, E-35 to E-38 |
| FR11 | E-16, E-25, E-36 |
| FR12 | E-07, E-20 |
| AC1 | E-01 to E-05 |
| AC2 | E-07, E-09 to E-12 |
| AC3 | E-15, E-27, E-34 |
| AC4 | E-17 to E-19 |
| AC5 | E-07, E-19 to E-21 |
| AC6 | E-22, E-23, E-26, E-28 |
| AC7 | E-16, E-24 to E-26, E-31, E-35 to E-38 |
| AC8 | E-29 to E-31, E-33 |
| AC9 | E-06, E-29 |
| AC10 | E-07, E-14, E-20, E-28, E-39 |
| AC11 | This suite as a whole |

## Approved decisions not stated in the spec

- HR and ADMIN both have all five endpoints.
- Field limits, phone format, date format, `employeeCode` upper-cased and
  immutable, strict bodies.
- Department checks on PATCH apply only when `departmentId` changes.
- Repeating the current status is a no-op.
- List order and page limits; CSRF protection on POST and PATCH.

## Not covered and open points

- Search and filtering (Feature 08), audit logging and OpenAPI documentation.
- Behaviour not defined: allowed characters in `employeeCode` beyond the
  rejected NUL and lone surrogates, surrounding whitespace in `phone` or
  `dateOfJoining`, empty or unknown query parameters, message texts.
- `prisma/seed.js` stores phones containing dashes, which the approved phone
  rule rejects on input.
