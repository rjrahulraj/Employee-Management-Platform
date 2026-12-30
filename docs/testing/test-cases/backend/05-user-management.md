# Test Cases: Feature 05 — User Management

Source of truth: `.claude/specs/backend/05-user-management.md` (the "Approved
clarifications" subsection overrides the examples in sections 5 and 6)
Plan: `.claude/plans/backend/05-user-management.md`

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 05 only
npx vitest run tests/integration/users tests/unit/userValidator tests/unit/hashPassword
```

The migration step is listed explicitly because the installed Vitest (2.1.9)
does not read `test.projects`, so the `globalSetup` declared there does not run.

All data is synthetic and `resetDb()` runs before each database test. The
atomicity tests create a temporary trigger on `refresh_tokens` and drop it
afterwards, so the database user needs permission to create functions and
triggers.

## Files

| Key | File (under `application/backend/tests/`) |
|---|---|
| ACC | `integration/usersAccess.test.js` |
| CRE | `integration/usersCreate.test.js` |
| READ | `integration/usersRead.test.js` |
| UPD | `integration/usersUpdate.test.js` |
| STAT | `integration/usersStatus.test.js` |
| SAFE | `integration/usersAdminSafety.test.js` |
| REV | `integration/usersSessionRevocation.test.js` |
| LOG | `integration/usersLogging.test.js` |
| RACE | `integration/usersLoginRace.test.js` |
| VAL | `unit/userValidator.test.js` |
| HASH | `unit/hashPassword.test.js` |

Shared helpers: `helpers/usersApi.js`, `helpers/locks.js`.

## Test cases

| ID | Case | Expected | Traces to | Files |
|---|---|---|---|---|
| U-01 | Active ADMIN calls each of the five endpoints | 2xx | AC1, FR9 | ACC |
| U-02 | No session, tampered token, refresh cookie only, deactivated ADMIN | 401 `UNAUTHENTICATED`, no change | AC1, FR9 | ACC |
| U-03 | HR calls each endpoint, including own record and invalid input | 403 `FORBIDDEN`, no change | AC1, FR9 | ACC |
| U-04 | Unsafe method without the CSRF header | 403, no change | AC1 | ACC |
| U-05 | `DELETE /users/:id` | 404, user kept | Spec 7, 11 | ACC |
| U-06 | Create ADMIN and HR users | 201, "User created successfully", public fields only, active | AC2, AC8, FR1, FR10 | CRE |
| U-07 | Name trimmed; 1 and 100 characters; email trimmed and lowercased | Accepted and normalized | AC2, FR1 | CRE, VAL |
| U-08 | Password stored | bcrypt hash with `BCRYPT_ROUNDS`, verifies, no plaintext | AC4, FR8 | CRE, HASH |
| U-09 | Created user logs in | 200 | AC2, AC4 | CRE |
| U-10 | Password of 12 characters, 72 bytes (ASCII and multibyte), with spaces | Accepted, login works | AC2, FR1 | CRE, VAL |
| U-11 | 11 characters, 73 bytes, each missing character class, empty | 400, nothing created | AC2, FR1 | CRE, VAL |
| U-12 | Missing fields, bad types, invalid name, email or role | 400 `VALIDATION_ERROR` | AC2, AC11 | CRE, VAL |
| U-13 | Unsupported fields on create | 400, nothing created | AC2, AC11 | CRE, VAL |
| U-14 | Duplicate email: exact, other case, whitespace, inactive owner | 409 `CONFLICT` | AC3, FR7 | CRE |
| U-15 | Concurrent duplicate creation | One 201, one 409, one row | AC3, FR7 | CRE |
| U-16 | List defaults, page walk, limit 100, page past the end, inactive users | 200, "Users retrieved successfully", correct `meta`, no overlap | AC5, FR2 | READ |
| U-17 | Invalid or repeated `page`, `limit`, `search` | 400 | AC5, AC11 | READ, VAL |
| U-18 | Search: partial, case-insensitive, email only, paginated, no match | Filtered result; no match gives `total` 0, `totalPages` 0 | AC5, FR2 | READ |
| U-19 | Get active and inactive users | 200, exact public fields matching the database | AC6, AC8, FR3 | READ |
| U-20 | Unknown id; malformed id (get, update, status) | 404 `NOT_FOUND`; 400 | AC6, AC11 | READ, UPD, STAT, VAL |
| U-21 | Update name, email, role, or all three | 200, only those fields change | AC6, AC7, FR4, FR5 | UPD |
| U-22 | Update with invalid values or unsupported fields, including `status`, `isActive`, `password` | 400, nothing applied | AC6, AC11 | UPD, VAL |
| U-23 | Update to a taken email (exact, case, whitespace, with a role change, concurrent) | 409, nothing applied or revoked | AC3, FR7 | UPD |
| U-24 | Deactivate a user | 200; login, `/me` and refresh then fail | AC7, AC10, FR6 | STAT |
| U-25 | Reactivate a user | 200; login works; old sessions stay revoked | AC7, FR6 | STAT |
| U-26 | Same status again | 200, row unchanged | AC7 | STAT |
| U-27 | Invalid status body | 400, nothing changes | AC7, AC11 | STAT, VAL |
| U-28 | Self-deactivation, including an upper-case id | 409 (upper-case id: 400 or 409) | AC9 | SAFE |
| U-29 | Only active admin demotes itself; inactive admins do not count | 409, nothing changes | AC9 | SAFE |
| U-30 | Self-demotion with another active admin | 200, own sessions revoked, next request 403 | AC9, AC10 | SAFE |
| U-31 | Demote or deactivate another admin; demote an inactive admin | 200 | AC7, AC9 | SAFE |
| U-32 | Only admin renames itself or repeats its role or status | 200; sessions kept | AC9 | SAFE |
| U-33 | Two admins concurrently demote or deactivate each other or themselves | Exactly one 200; one active admin remains | AC9 | SAFE |
| U-34 | Deactivation and role change with several session families | All the target's sessions revoked, others kept | AC10, FR11 | REV |
| U-35 | Name or email change, same role, same status | Nothing revoked | AC10 | REV |
| U-36 | Revocation fails in the database | 5xx, status and role rolled back | AC10, spec 7 (atomicity) | REV |
| U-37 | Refresh in progress during deactivation or role change | No active session remains | AC10, FR11 | REV |
| U-38 | Logs across successful and rejected requests | No password or hash | AC4, AC8, FR10 | LOG |
| U-39 | Login in flight while a deactivation commits | 401 `INVALID_CREDENTIALS`, same body as any bad login, no cookies, no active token | AC10, FR11 | RACE |
| U-40 | Login in flight while a promotion or demotion commits | 200 with the new role; the only active token is this login's, created after the change | AC10, FR11 | RACE |
| U-41 | `search` value in logs: encoded, unencoded, containing `&` and `=`, between `page` and `limit`, repeated | Value in no log output; path and other parameters stay visible | No unnecessary PII in logs (backend rules), code review | LOG |
| U-42 | `search` value in logs of rejected requests (400, 401, 403) | Same as U-41 | No unnecessary PII in logs (backend rules), code review | LOG |
| U-43 | Search for `_`, `%` or backslash, alone or inside a term | Only addresses containing the characters literally | AC5, user-approved | READ |
| U-44 | `PATCH /:id` with `{}` | 400 `VALIDATION_ERROR`, user and sessions unchanged | AC6, AC11, user-approved | UPD |

U-39 and U-40 hold the change uncommitted under the user's session lock
(`commitChangeDuring` in `helpers/locks.js`) and fail if the login did not wait
for that lock, so they cannot pass without an actual overlap.

Every response carrying a user is checked for exactly `id`, `name`, `email`,
`role`, `isActive`, `createdAt`, `updatedAt`, and for the absence of password
and token data (AC8). AC11 is met by this suite as a whole.

## User-approved behaviour not stated in the spec

- `%`, `_` and backslash in `search` are matched literally (U-43).
- `PATCH /:id` with an empty body returns 400 `VALIDATION_ERROR` and changes
  nothing (U-44).

## Not covered (behaviour not defined by the spec)

- Unknown query parameters, empty `search`, empty `page` or `limit`, and a
  maximum `search` length.
- List ordering.
- Success messages other than create and list.
