# Test Cases: Feature 09 — Dashboard APIs

Source of truth: `.claude/specs/backend/09-dashboard-apis.md`,
plus the approved decisions listed below
Plan: `.claude/plans/backend/09-dashboard-apis.md`

Status: executed against the implementation. All 208 Feature 09 tests pass
(180 integration, 28 unit).

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 09 only
npx vitest run tests/unit/dashboardValidator.test.js tests/integration/dashboard
```

All data is synthetic and `resetDb()` runs before each database test.

## Files

| Key | File (under `application/backend/tests/`) | Tests |
|---|---|---|
| OVR | `integration/dashboardOverview.test.js` | 7 |
| DIST | `integration/dashboardDistribution.test.js` | 10 |
| TRND | `integration/dashboardJoiningTrends.test.js` | 66 |
| REC | `integration/dashboardRecentEmployees.test.js` | 31 |
| ACC | `integration/dashboardAccess.test.js` | 38 |
| ROLE | `integration/dashboardRoleGuard.test.js` | 6 |
| SAFE | `integration/dashboardDataSafety.test.js` | 9 |
| SQL | `integration/dashboardQueries.test.js` | 13 |
| UNIT | `unit/dashboardValidator.test.js` | 28 |

Helper: `helpers/dashboardApi.js`, on top of the existing `auth`, `authApi`,
`usersApi`, `departmentsApi`, `employeesApi` and `db` helpers.

The unit tests cover the query schemas (D-28 to D-31 and D-47, plus defaults).
There is no service unit test: the service is covered through the API against the
real database.

## Test cases

### Overview

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-01 | Mixed statuses and roles; inactive users of both kinds | Exact body; `byRole` counts inactive users too | AC1, FR1-FR3, FR7 | OVR |
| D-02 | More than 100 employees, departments and users | Full counts, not a page | AC1 | OVR |
| D-03 | Every employee and department inactive | `active` 0 | AC1, FR2, FR3 | OVR |
| D-04 | Data changed between two requests | Second response shows the new state | AC1 | OVR |
| D-05 | Only the caller exists (ADMIN, then HR) | Zero counts; `users.total` 1; unused role 0 | AC5, FR11 | OVR |
| D-06 | Unknown parameters | Ignored | AC9 | OVR |

### Department distribution

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-10 | Several departments, mixed employee statuses, one inactive department | Active departments only, sorted by name; all assigned employees counted; zero included; exact item fields | AC2, FR4 | DIST |
| D-11 | 25 departments | All returned, no `meta` | AC2 | DIST |
| D-12 | Employees moved between departments | Counts follow | AC2 | DIST |
| D-13 | No departments; only inactive departments | `[]` | AC5, FR11 | DIST |
| D-14 | Departments without employees | Zero counts | AC2, AC5 | DIST |
| D-15 | Unknown parameters, including `includeInactive` and paging | Ignored | AC9 | DIST |

### Joining trends

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-20 | `groupBy` omitted and `month` | `YYYY-MM`, ascending, no zero filling | AC3, FR5 | TRND |
| D-21 | `groupBy=year` | `YYYY`, ascending | AC3, FR5 | TRND |
| D-22 | Inactive employees and inactive departments | Counted | AC3 | TRND |
| D-23 | `createdAt` differs from the joining date | Grouping and range use the joining date | AC3, FR5 | TRND |
| D-24 | No range; joins in 1990 and 2099 | Both returned | FR10 | TRND |
| D-25 | Last and first days of months and years | Correct period | AC3 | TRND |
| D-26 | `from`, `to`, both, equal, no match, with `groupBy=year`, very large, leap day | Inclusive, independent bounds; `[]` when nothing matches | AC3, AC5, FR10 | TRND |
| D-27 | No employees | `[]` | AC5, FR11 | TRND |
| D-28 | `from` or `to` empty, impossible, year `0000` or wrong format | 400 on `query.from` / `query.to` | AC9 | TRND |
| D-29 | `from` later than `to` | 400 on `query.from` | AC9 | TRND |
| D-30 | Invalid or empty `groupBy` | 400 on `query.groupBy` | AC9 | TRND |
| D-31 | Repeated `from`, `to`, `groupBy` | 400 | AC9 | TRND |
| D-32 | Unknown parameters | Ignored | AC9 | TRND |

### Recent employees

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-40 | Default, and `limit` 1, 2, 6, 20 | 5 by default; the newest `limit` records | AC4, FR6 | REC |
| D-41 | Fewer employees than the limit | All returned | AC4 | REC |
| D-42 | Inactive employee in an inactive department | Same item shape and values as the employee API | AC4, AC8 | REC |
| D-43 | Insertion, joining date and `updatedAt` order all differ from `createdAt` | `createdAt` descending | FR6 | REC |
| D-44 | Equal `createdAt`, also at the cut | `id` ascending | FR6 | REC |
| D-45 | Employee added between requests | Listed first | FR6 | REC |
| D-46 | No employees | `[]` | AC5, FR11 | REC |
| D-47 | `limit` empty, 0, negative, over 20, non-integer, huge or repeated | 400 on `query.limit` | AC9 | REC |
| D-48 | Unknown parameters, including sorting and `select` | Ignored | AC8, AC9 | REC |

### Access, safety and queries (all four endpoints)

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| D-50 | Active ADMIN and HR | 200 | AC6, FR8 | ACC |
| D-51 | No session, tampered, expired, unknown user, deactivated user, refresh cookie only | 401, no data | AC6 | ACC |
| D-52 | Invalid query without a session | 401, no details | AC6, AC9 | ACC |
| D-53 | Another role, also with an invalid query | 403, no details | AC6 | ROLE |
| D-54 | Response content for ADMIN and HR | No hashes, tokens, user ids or emails, department description or column names | AC8 | SAFE |
| D-55 | Valid and rejected requests | No table changes | Spec 7 | SAFE |
| D-56 | SQL of overview, distribution and trends | Every read of counted rows aggregates | AC7, FR9 | SQL |
| D-57 | SQL of recent employees | Limited in the database | AC7, Spec 8 | SQL |
| D-58 | SQL of each endpoint | `password_hash` never read | AC8, Spec 8 | SQL |
| D-59 | More departments, employees and periods | Same number of queries | Spec 8 (no N+1) | SQL |

## Coverage by acceptance criterion

| Criterion | Cases |
|---|---|
| AC1 | D-01 to D-04 |
| AC2 | D-10 to D-12, D-14 |
| AC3 | D-20 to D-23, D-25, D-26 |
| AC4 | D-40 to D-42 |
| AC5 | D-05, D-13, D-14, D-26, D-27, D-46 |
| AC6 | D-50 to D-53 |
| AC7 | D-56, D-57 |
| AC8 | D-42, D-48, D-54, D-58 |
| AC9 | D-06, D-15, D-28 to D-32, D-47, D-48, D-52 |
| AC10 | This suite as a whole |

## Approved decisions not stated in the spec

- `overview.users` is `{ total, active, inactive, byRole: { ADMIN, HR } }`.
  `byRole` counts every user of the role, whatever the status.
  `employees` and `departments` are exactly `{ total, active, inactive }`.
- Distribution lists active departments only, including empty ones, counts all
  assigned employees, sorts by name, and returns exactly `departmentId`,
  `departmentName`, `employeeCount`.
- Joining trends return only periods with a join, ascending, as `{ period, count }`.
  `from` and `to` are optional, independent and inclusive, with no default range.
  All employees count. Invalid dates, `from` later than `to` and an invalid
  `groupBy` give 400; `from` equal to `to` is valid.
- Recent employees use the employee API item shape, include inactive employees,
  and are ordered by `createdAt` descending, then `id` ascending. `limit`
  defaults to 5 with a maximum of 20; other values and repeats give 400.
- Unknown parameters are ignored. Authorization runs before validation.

## Assumptions the implementation must meet

- Following existing conventions: empty `from`, `to`, `groupBy` or `limit`, year
  `0000`, and a repeated `from`, `to` or `groupBy` give 400.
- Dashboard responses carry no `meta`.
- The `recent-employees` success message is a string; its text is not asserted.
- D-56 to D-59: queries go through the shared client in `src/config/prisma.js`;
  aggregating SQL contains `COUNT(`, `SUM(` or `GROUP BY`; recent employees uses
  `LIMIT`. `GET /api/v1/auth/me` is used to identify authentication's queries.

## Not covered and open points

- The SQL checks cannot prove that month or year bucketing happens in the
  database (grouping by day and summing in the application would pass), or that
  no aggregate query also returns plain rows. Confirm by code review.
- Consistency between counts under concurrent writes is not defined by the spec.
- Running independent queries in parallel, index choice and performance are not
  tested.
- Behaviour not defined: letter case of `groupBy` values; ordering of mixed-case
  or non-ASCII department names; message texts for errors and for recent
  employees.
- Server time zones other than the machine's own are not exercised. The joining
  date is a `DATE` column.
- Unexpected database errors are left to the existing central error-handler tests.
- OpenAPI documentation is not tested.
- Regression of existing APIs (plan section 5) relies on the existing suites.
