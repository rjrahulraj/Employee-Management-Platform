# Test Cases: Feature 08 — Employee Search, Filter and Pagination

Source of truth: `.claude/specs/backend/08-employee-search-filter-pagination.md`,
plus the approved decisions listed below
Plan: `.claude/plans/backend/08-employee-search-filter-pagination.md`

Status: written before implementation. Not yet executed.

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 08 (also runs the Feature 07 employee suites as regression)
npx vitest run tests/integration/employees tests/unit/employeeValidator
```

All data is synthetic and `resetDb()` runs before each database test.

## Files

| Key | File (under `application/backend/tests/`) |
|---|---|
| VAL | `unit/employeeValidator.test.js` |
| SRCH | `integration/employeesSearch.test.js` |
| FILT | `integration/employeesSearchFilters.test.js` |
| QRY | `integration/employeesSearchValidation.test.js` |
| SORT | `integration/employeesSearchSorting.test.js` |
| ACC | `integration/employeesSearchAccess.test.js` |
| REG | `integration/employeesRead.test.js`, `integration/employeesAccess.test.js` (Feature 07, unchanged) |

Helper: `helpers/employeeSearchApi.js`, on top of the existing `employeesApi`,
`departmentsApi`, `usersApi`, `authApi` and `db` helpers.

## Names and assumptions the implementation must meet

- `listEmployeesQuerySchema` validates every query parameter, including the
  `dateFrom`/`dateTo` order, and keeps the API parameter names `search`,
  `departmentId` and `designation`. It trims the two text values and lower-cases
  `departmentId`.
- Validation details name the parameter as `query.<name>`, as the existing
  `validate` middleware does.
- NUL characters and lone surrogates in `search` and `designation`, and year
  `0000` in dates, are rejected, following the existing validator convention.

## Test cases

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| S-01 | Search by first name, last name, full name, email, code; whole, partial, other case, surrounding spaces | Only the matching employee | AC1, FR1 | SRCH |
| S-02 | One term hits a different field on several employees; several partial hits | All of them (OR) | AC1, FR1 | SRCH |
| S-03 | Full name across the boundary; names containing spaces; 201-character full name | Substring of `firstName lastName` only | AC1, FR1 | SRCH |
| S-04 | Search for phone, designation, department name or id | Empty | FR1 | SRCH |
| S-05 | Search matching nothing | `[]`, `total` 0, `totalPages` 0 | AC4, FR9 | SRCH |
| S-06 | Empty or whitespace-only `search` | Ignored; other filters still apply | AC10 | SRCH, VAL |
| S-07 | `%`, `_`, `\`, quotes, regex and SQL-like text in `search` | Literal match, no error | AC1, FR10 | SRCH |
| S-07a | `%`, `_`, `\` after the space of a full-name `search`, with decoys that match if unescaped | Literal match only | AC1, FR1, FR10 | SRCH |
| S-08 | `search` of 254 characters, also padded; 255; NUL | 200; 400; 400 | AC8, FR10 | SRCH, VAL |
| S-09 | Search results include inactive employees and departments | Approved fields only | AC1, AC10 | SRCH |
| S-10 | `departmentId`: known, upper-case, unknown, malformed | Filtered; filtered; empty; 400 | AC2, AC8, FR2 | FILT, VAL |
| S-11 | `isActive` `true`, `false`, omitted | Active, inactive, both | AC2, FR3 | FILT |
| S-12 | `designation`: whole value, other case, padded, partial value | Whole-value match only | AC2, FR4 | FILT |
| S-13 | `%`, `_`, `\` in `designation` | Literal | AC2, FR10 | FILT |
| S-14 | `designation` of 100 characters, also padded; 101 | 200; 400 | AC8, FR10 | FILT, VAL |
| S-15 | `dateFrom`, `dateTo`, both, equal, no match, leap day | Inclusive bounds on the joining date | AC2, FR5 | FILT, VAL |
| S-16 | `dateFrom` later than `dateTo` | 400 | AC8, FR5 | FILT, VAL |
| S-17 | All filters with search; full-name search with filters; contradictory filters | AND of filters with the OR search | AC3, FR8 | FILT |
| S-18 | Empty `departmentId`, `isActive`, `designation`, dates, `sortBy`, `sortOrder`, `page`, `limit` | 400 with field detail | AC8, FR10 | QRY, VAL |
| S-19 | Invalid boolean, date, `sortBy` or `sortOrder` | 400 with field detail, no internals | AC5, AC8, FR7 | QRY, VAL |
| S-20 | Repeated parameter | 400 | AC8, FR10 | QRY, VAL |
| S-21 | Unknown parameters, including `passwordHash`, `status`, `where[...]`, `orderBy` | Ignored; approved fields only | AC5, AC10 | QRY, VAL |
| S-22 | Each `sortBy` field ascending, descending and without `sortOrder` | Ordered; default `desc` | AC5, FR7 | SORT |
| S-23 | `sortOrder` alone; neither parameter | `createdAt` ascending; newest first | AC5, AC10 | SORT |
| S-24 | Equal sort values, both directions, across pages | `id` ascending within ties | AC6 | SORT |
| S-25 | Sort applied before the page is cut | Global order, not per page | AC4, AC7 | SORT |
| S-26 | Filtered results: default limit, page walk, past the end, no match | `meta` reflects the filtered total | AC4, FR6, FR9 | SORT |
| S-27 | Search, filters, sort and page in one request | Correct page and totals | AC3, AC4 | SORT |
| S-28 | 105 matches with `limit` 100 | 100 then 5, no overlap | AC4, AC7, FR6 | SORT |
| S-29 | ADMIN and HR search, filter and sort | 200; 400 for an invalid query | AC9, FR11 | ACC |
| S-30 | No session or another role, with a valid or invalid query | 401 or 403, no details | AC9, FR11 | ACC |
| S-31 | Existing listing: defaults, limits, `page`/`limit` errors, access | Unchanged | AC10 | REG |

## Coverage by requirement

| Requirement | Cases |
|---|---|
| FR1 | S-01 to S-04, S-07 |
| FR2 | S-10 |
| FR3 | S-11 |
| FR4 | S-12 to S-14 |
| FR5 | S-15, S-16 |
| FR6 | S-26, S-28, S-31 |
| FR7 | S-19, S-22 to S-24 |
| FR8 | S-17, S-27 |
| FR9 | S-05, S-26 |
| FR10 | S-07, S-08, S-13, S-14, S-18, S-20 |
| FR11 | S-29, S-30 |
| AC1 | S-01 to S-03, S-07, S-09 |
| AC2 | S-10 to S-15 |
| AC3 | S-17, S-27 |
| AC4 | S-05, S-25 to S-28 |
| AC5 | S-19, S-21 to S-23 |
| AC6 | S-24 |
| AC7 | S-25, S-28 (behaviour only; confirm by code review) |
| AC8 | S-08, S-10, S-14, S-16, S-18 to S-20 |
| AC9 | S-29, S-30 |
| AC10 | S-06, S-09, S-21, S-23, S-31 |
| AC11 | This suite as a whole |

## Approved decisions not stated in the spec

- `designation` is a trimmed, case-insensitive whole-value match.
- A well-formed unknown `departmentId` gives an empty list; a malformed one 400.
- Empty or whitespace-only `search` is ignored; other empty parameters give 400.
- `search` is at most 254 characters and `designation` 100, after trimming.
- Unknown parameters are ignored; a repeated parameter gives 400.
- `%`, `_` and `\` are literal.
- The sort tie-breaker is `id` ascending for both directions.

## Not covered and open points

- AC7: database-level execution cannot be proven through HTTP. Review the query
  for in-memory filtering, sorting or slicing.
- Performance and index choice are not tested.
- Behaviour not defined: letter case of `sortBy` and `sortOrder` values;
  ordering of mixed-case or non-ASCII names; accent folding in search; reversed
  word order or repeated spaces in a full-name search; the field named for a
  reversed date range; message texts; repeated unknown parameters.
- `search` redaction in request logs is already covered by
  `integration/usersLogging.test.js`; it is not repeated for employees.
- OpenAPI documentation is not tested.
