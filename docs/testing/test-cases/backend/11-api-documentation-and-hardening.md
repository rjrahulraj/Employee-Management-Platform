# Test Cases: Feature 11 — API Documentation and Hardening

Source of truth: `.claude/specs/backend/11-api-documentation-and-hardening.md`,
plus the approved clarifications below
Plan: `.claude/plans/backend/11-api-documentation-and-hardening.md`

Status: written before implementation, except AD-83 to AD-86, added after the
behaviour they cover was approved and implemented. The code-review cases
(AD-10 to AD-12, AD-35, AD-68, AD-69 and AD-100 to AD-102) were written before
their fixes. Results are reported by the test run and are not recorded in this
document.

## Setup and execution

Prerequisite: PostgreSQL on port 5433 with the `emp_dev_test` database, and the
packages `swagger-ui-express` (runtime) and `@seriousme/openapi-schema-validator`
(development) installed.

```bash
# from the repository root
docker compose -f application/docker-compose.yml up -d postgres

# from application/backend (bash; in PowerShell set $env:DATABASE_URL first)
npm install
npm run db:generate
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/emp_dev_test npm run db:test:setup
npm test

# Feature 11 only
npx vitest run tests/unit/apiDocsConfig tests/unit/loggerRedaction tests/unit/errorHandlerPrismaLogging tests/unit/environmentDocs tests/integration/apiDocsExposure tests/integration/openapi tests/integration/healthAliases tests/integration/clientErrorResponses
```

All data is synthetic and `resetDb()` runs before each database test.

## Approved clarifications (treated as part of the spec)

**Authentication in OpenAPI.** Cookie only. No bearer scheme, because the
application ignores the `Authorization` header (spec 03). This replaces the
"bearer access-token" wording of the spec.

**Health.** `GET /health/live` and `GET /health/ready` are root aliases with the
behaviour and body of `/api/v1/health` and `/api/v1/health/ready`. The existing
paths stay. No authentication.

**Documentation exposure.** Enabled in development and test; disabled in
production unless `API_DOCS_ENABLED=true`. Only `true` and `false` are accepted;
anything else aborts startup. `config.API_DOCS_ENABLED` is a boolean and `false`
disables in any environment. Disabled routes give the standard 404 `NOT_FOUND`.

**Production safety.** Startup aborts for `COOKIE_SECURE=false` or
`TRUST_PROXY=true` or a hop count above 5. Hop counts 0 to 5, an unset
`COOKIE_SECURE` and `COOKIE_SECURE=true` are accepted. Development and test
allow both unsafe values and larger hop counts.

**Documentation files (code review).** Under `/api/docs` only the HTML page,
`swagger-ui-init.js`, `swagger-ui-bundle.js`,
`swagger-ui-standalone-preset.js`, `swagger-ui.css` and the favicon PNGs are
served. Everything else gives the standard 404 `NOT_FOUND`.

**Client errors (code review).** Refused request headers on a served file keep
their 4xx status (such as 412 or 416), and a badly percent-encoded path
parameter gives 400 without echoing the input, in every environment. Both use
the JSON error envelope with `VALIDATION_ERROR` and write no error-level log.

**Error `details` (code review).** The OpenAPI description says the field "may
be" present.

**Unmapped database errors.** Any Prisma error that reaches the generic 500 (a
validation error, or an unmapped known-request code such as `P2010`) returns
"An unexpected error occurred" in every environment. Only the request id, error
name and code are logged, never the message, error object or stack.

**Unchanged.** JSON bodies only (no URL-encoded parser), no general API rate
limit, and development/test 500 responses for non-Prisma errors keep returning
the error message.

## Files

| Key | File (under `application/backend/tests/`) | Tests |
|---|---|---|
| EXP | `integration/apiDocsExposure.test.js` | 41 |
| DOC | `integration/openapiDocument.test.js` | 112 |
| CONF | `integration/openapiConformance.test.js` | 16 |
| HEA | `integration/healthAliases.test.js` | 6 |
| CLI | `integration/clientErrorResponses.test.js` | 30 |
| CFG | `unit/apiDocsConfig.test.js` | 42 |
| LOG | `unit/loggerRedaction.test.js` | 15 |
| ERR | `unit/errorHandlerPrismaLogging.test.js` | 39 |
| ENV | `unit/environmentDocs.test.js` | 4 |
| AUTH | `integration/authenticateOutage.test.js` | 4 |

Total: 309 (100 unit, 209 integration). Helper: `helpers/openapiDoc.js`.

## Acceptance criteria

Numbered in the order of the spec's list.

| ID | Criterion |
|---|---|
| AC1 | Every implemented API endpoint is represented accurately in OpenAPI |
| AC2 | Swagger UI loads the specification successfully |
| AC3 | Authentication, refresh-cookie behaviour and role restrictions are documented |
| AC4 | Existing security controls are verified and missing protections are added |
| AC5 | Sensitive values are redacted from logs and never returned in API errors |
| AC6 | Invalid production configuration prevents startup |
| AC7 | Health and readiness endpoints behave correctly |
| AC8 | Existing feature tests continue to pass |
| AC9 | New tests cover documentation availability and hardening behaviour |
| AC10 | No duplicate routes, middleware, configuration or database models |

## Test cases

### Availability and exposure (EXP)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-01 | `GET /api/v1/openapi.json` without authentication | 200, JSON, raw OpenAPI 3.1 document (no envelope) | AC1 |
| AD-02 | `GET /api/docs`, following redirects | 200 HTML Swagger UI page | AC2 |
| AD-03 | `/api/docs/swagger-ui-bundle.js` | 200 JavaScript | AC2 |
| AD-04 | UI initialisation script | Refers to the document URL or embeds the document | AC2 |
| AD-05 | Scripts of the page | All external, none inline | AC2, AC4 |
| AD-06 | Headers of the UI, bundle and document | Helmet headers; CSP allows no inline or eval script | AC4 |
| AD-07 | Development, test, and production with `true` | Document and UI served | AC2 |
| AD-08 | Production default or `false`; development or test with `false` | All documentation URLs give the standard 404 | AC4 |
| AD-09 | Documentation disabled | API still served | AC4 |
| AD-10 | Init script, bundle, standalone preset, stylesheet and both favicons | 200 with the matching content type | AC2 |
| AD-11 | Every script and link of the HTML page, resolved against the page URL | Under `/api/docs/`, 200 | AC2 |
| AD-12 | Any other file: `index.html`, `swagger-initializer.js`, `README.md`, source maps, `package.json` (also as `package%2ejson`), other distribution files | Standard JSON 404 `NOT_FOUND` with the request id | AC4, AC5 |

### Document content (DOC)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-20 | Schema validation | Valid OpenAPI 3.1, all references resolve | AC1 |
| AD-21 | Paths and methods against the real routers plus root routes | Exactly equal; a new undocumented route fails | AC1 |
| AD-22 | `{id}` paths | Required `id` path parameter | AC1 |
| AD-23 | Security schemes | Only `accessTokenCookie` and `refreshTokenCookie`, `apiKey` in cookie, names from configuration (also custom names) | AC3 |
| AD-24 | health, login, logout, openapi.json | No security requirement, no roles | AC3 |
| AD-25 | refresh | Requires `refreshTokenCookie` | AC3 |
| AD-26 | Every other operation | Requires `accessTokenCookie`, has `x-roles`; `/auth/me` is ADMIN and HR | AC3 |
| AD-27 | Every POST and PATCH | Required `X-Requested-With` header parameter | AC1, AC3 |
| AD-28 | Request bodies | Property and required names match the Zod validators; strict bodies have `additionalProperties: false`; none on refresh and logout | AC1 |
| AD-29 | Query parameters of every GET | Names match the validators; none required | AC1 |
| AD-30 | Limits and enums | password `minLength` 12 (not on login, max 128), names `maxLength` 100, `limit` maxima, `sortBy`, `groupBy` | AC1 |
| AD-31 | Component schemas | `User`, `AuthUser`, `Department`, `Employee`, `AuditLog`, `ErrorResponse` with flat `properties` | AC1 |
| AD-32 | Response formats | Success envelope, pagination `meta`, error envelope on every 4xx/5xx | AC1 |
| AD-33 | Status codes per operation | All real statuses documented, no impossible ones | AC1 |
| AD-34 | Secrets and internals | No secret value, connection string, hash, internal column or ORM name | AC5 |
| AD-35 | Description of the error `details` field | Says it "may" be present | AC1 |

### Document against behaviour (CONF)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-40 | Every operation without a cookie | 401 exactly where a cookie is documented | AC3, AC4 |
| AD-41 | Every operation with `x-roles`, as ADMIN and HR | 403 exactly for roles not listed | AC3, AC4 |
| AD-42 | Real success and error responses of users, departments, employees, dashboard, audit, auth and health | Status documented; no undocumented or missing field; types and enums match | AC1 |
| AD-43 | Component schemas against real objects | Same property names | AC1 |
| AD-44 | Login and refresh over their limits | 429 as documented | AC1 |
| AD-45 | Readiness with the database unavailable | 503 as documented | AC1, AC7 |

### Health aliases (HEA)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-50 | `GET /health/live` | Same body shape as `/api/v1/health`, no authentication | AC7 |
| AD-51 | Liveness with a failing database | 200, database not queried | AC7 |
| AD-52 | Request id and security headers | Present | AC4 |
| AD-53 | `GET /health/ready`, database available | Same body as `/api/v1/health/ready` | AC7 |
| AD-54 | Database rejects | 503 like the existing path, no internal detail | AC5, AC7 |
| AD-55 | Database does not respond | 503 | AC7 |

### Configuration (CFG)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-60 | `API_DOCS_ENABLED` unset | `true` in development and test, `false` in production | AC6 |
| AD-61 | `true` / `false` in each environment | Matching boolean | AC6 |
| AD-62 | Any other value, including empty | Startup aborts naming the variable | AC6 |
| AD-63 | Production with `COOKIE_SECURE=false` or `TRUST_PROXY=true` | Startup aborts naming the variable | AC6 |
| AD-64 | Production with another `COOKIE_SECURE` text (`TRUE`, `yes`, `0`, empty) | Startup aborts or cookies stay `Secure` | AC4, AC6 |
| AD-65 | Production with safe values | Accepted | AC6 |
| AD-66 | Development and test with both unsafe values | Accepted | AC6 |
| AD-67 | Abort messages | No JWT secret or database password | AC5 |
| AD-68 | Production with `TRUST_PROXY` 0, 3, 4 or 5 (and AD-65 values); 6, 10 or 1000 | Up to 5 accepted; above 5 startup aborts naming the variable | AC4, AC6 |
| AD-69 | Development and test with `TRUST_PROXY` 6 or 10 | Accepted | AC6 |

### Log redaction (LOG)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-70 | `password`, `passwordHash`, `token`, `accessToken`, `refreshToken`, top level and nested one level | `[REDACTED]` | AC5 |
| AD-71 | `authorization`, `cookie`, `set-cookie` headers | `[REDACTED]` | AC5 |
| AD-72 | Operational fields | Kept | AC5 |

### Database error logging (ERR)

AD-80 to AD-82 run in test and production mode for the initialization,
unknown-request and panic errors. AD-83 to AD-85 run in test, development and
production mode for a validation error and a known-request error with code
`P2010`. AD-86 runs in the same three modes for a plain `Error`.

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-80 | 5xx Prisma error | `logger.error` with request id, error name, and code if present | AC4 |
| AD-81 | Log content | No raw Prisma message | AC5 |
| AD-82 | Response | 503 `SERVICE_UNAVAILABLE`, no internal detail | AC5 |
| AD-83 | Unmapped Prisma error, log call | One `logger.error` with only request id, error name and code, plus a fixed text | AC4, AC5 |
| AD-84 | Unmapped Prisma error, log content | Needle values of the message appear in no log call | AC5 |
| AD-85 | Unmapped Prisma error, response | 500 `INTERNAL_ERROR`, "An unexpected error occurred", no needle value | AC5 |
| AD-86 | Non-Prisma error | Error object logged; message returned in test and development, generic in production | AC4, AC5 |

### Operational documentation (ENV)

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-90 | `.env.example` variables | Every variable of the application and seed, commented lines included | AC6 |
| AD-91 | `.env.example` values | Placeholders only; local database | AC5 |
| AD-92 | Active `.env.example` values with a real secret | Development configuration loads | AC6 |
| AD-93 | `README.md` | Mentions `/api/docs` | AC2 |

### Client errors (CLI)

All cases run in development, test and production mode.

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-100 | Unsatisfiable `Range` or failing `If-Match` on the bundle, stylesheet and a favicon | 416 or 412, `application/json` error envelope, `VALIDATION_ERROR` | AC4, AC5 |
| AD-101 | Badly percent-encoded id on users, departments and employees (GET and PATCH) with an ADMIN session | 400 `VALIDATION_ERROR`, input not echoed | AC4, AC5 |
| AD-102 | Logs of AD-100 and AD-101 | No error-level entry | AC4 |

### Authentication during a database failure (AUTH)

Added after the code review. A failed user lookup is a server fault, not an
expired session; token and user problems keep the identical 401 of spec 03.

| ID | Case | Expected | Traces to |
|---|---|---|---|
| AD-110 | Database unreachable during the user lookup | 503 `SERVICE_UNAVAILABLE`, logged by name and code, no internal detail | AC4, AC5 |
| AD-111 | Unmapped database error during the user lookup | Generic 500, logged by name and code | AC4, AC5 |
| AD-112 | Validly signed token with a non-UUID subject or none | Standard 401, database not queried | AC4 |

## Coverage by acceptance criterion

| Criterion | Cases |
|---|---|
| AC1 | AD-01, AD-20 to AD-22, AD-27 to AD-33, AD-35, AD-42 to AD-45 |
| AC2 | AD-02 to AD-05, AD-07, AD-10, AD-11, AD-93 |
| AC3 | AD-23 to AD-27, AD-40, AD-41 |
| AC4 | AD-05, AD-06, AD-08, AD-09, AD-12, AD-40, AD-41, AD-52, AD-64, AD-68, AD-80, AD-83, AD-86, AD-100 to AD-102, AD-110 to AD-112 |
| AC5 | AD-12, AD-34, AD-54, AD-67, AD-70 to AD-72, AD-81 to AD-86, AD-91, AD-100, AD-101, AD-110, AD-111 |
| AC6 | AD-60 to AD-66, AD-68, AD-69, AD-90, AD-92 |
| AC7 | AD-45, AD-50, AD-51, AD-53 to AD-55 |
| AC8 | The full `npm test` run |
| AC9 | This suite as a whole |
| AC10 | AD-21 (no undocumented route); otherwise review of the diff |

Controls already covered by earlier suites are not repeated: CORS allowlist and
credentials, authentication rate limits, body-size 413, per-feature
authentication and input validation, cookie attributes.

## Assumptions the implementation must meet

- Documented paths are full paths (`/api/v1/users/{id}`, `/health/live`).
  `/api/docs` itself is not a documented path.
- Roles are listed per operation in `x-roles`.
- Every 4xx and 5xx response has a JSON schema with `success`, `message`, `error`.
- A response schema declares every field the API returns. Only audit `metadata`
  may be a free-form object.
- 413, 415, 500 and 503 may be documented on any operation, and 400 on any POST
  or PATCH.
- The initialization error code (`errorCode` on the Prisma error) is logged.
- Routers stay mounted with a literal prefix in `src/routes/index.js`, without
  nested routers.

## Not covered and open points

- Non-Prisma errors that reach the generic 500 path are still logged with the
  whole error object, including message and stack. This is the intended existing
  behaviour; their content is not filtered by the handler.
- Unmapped Prisma errors are tested on the error handler directly, not through an
  HTTP request.
- Rendering of Swagger UI in a real browser is not tested.
- Parameter descriptions and examples are not checked.
- Body limits for URL-encoded content are not applicable: no such parser exists.
- AC10 has no dedicated automated check for duplicate middleware or models.
