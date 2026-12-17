# Spec 01: Backend Foundation

## 1. Metadata
- Feature ID: 01 | Name: backend-foundation | Area: backend
- Branch: `feature/01-backend-foundation` from `develop-backend`
- Plan: `.claude/plans/backend/01-backend-foundation.md`
- Status: DRAFT, pending approval. Dependencies: none (first backend feature).

## 2. Objective
Create the runnable, tested Express application skeleton in `application/backend/` that all later features build on: configuration, middleware pipeline, response/error conventions, validation helper, logging, health endpoint, and test/lint tooling. Works locally with no AWS and no database.

## 3. User stories
- As a developer, I can start the API locally with one command and see it respond.
- As a developer, I can add a feature by following fixed layer, response, error and validation conventions.
- As DevOps, I can point an ALB/ECS health check at a stable endpoint and read structured JSON logs.
    
## 4. Functional requirements
FR1. Express app is built by `createApp()` in `app.js` (no listening) and started by `server.js`, so tests use Supertest without a port.
FR2. Config is read once from environment (dotenv locally), validated at startup, exported as a frozen object. Invalid or missing required config aborts startup with a clear message that does not print secret values.
FR3. Middleware order: request ID, request logger, security headers, CORS, body parser (JSON, size-limited), routes under `/api/v1`, 404 handler, centralized error handler.
FR4. `GET /api/v1/health` returns service liveness (no auth, no DB).
FR5. Unknown routes return the standard 404 error response.
FR6. Standard success and error response helpers (section 7) used by all controllers and the error handler.
FR7. Error classes with status and code; central handler maps them to responses and logs server errors.
FR8. Reusable `validate({ body, params, query })` middleware using schemas; failures produce the standard validation error.
FR9. Structured JSON request logging with request ID and sensitive-field redaction.
FR10. Graceful shutdown on SIGTERM/SIGINT (stop accepting connections, finish in-flight requests, exit; forced exit after timeout).
FR11. Project tooling: scripts for dev, start, test, lint, format; `.env.example`, `.gitignore`, README.
FR12. Folder structure as defined in backend CLAUDE.md, with only the folders and files this spec needs populated.

## 5. Technical decisions (proposed, need approval; see section 14)
| Concern | Choice | Reason |
|---|---|---|
| Node | Current LTS (verify at init), pinned in `engines` and `.nvmrc` | Supported, matches future Docker base |
| Module system | ESM (`"type": "module"`) | Modern default, works with Vitest |
| Express | v5 | Current stable; async errors reach the error handler |
| Validation | Zod | Schema reuse for body/params/query and env |
| Testing | Vitest + Supertest | Fast, ESM-native |
| Lint/format | ESLint (flat config) + Prettier | Standard |
| Security headers | helmet | Established library |
| CORS | cors | Established library |
| Logging | pino + pino-http | JSON logs suit CloudWatch; no pretty-printer dependency |
| Env loading | dotenv | Local only; real env in ECS |
No other runtime dependencies. Login rate limiting (`express-rate-limit`) is deferred to spec 04.

## 6. Configuration
| Variable | Required | Default | Rule |
|---|---|---|---|
| `NODE_ENV` | no | `development` | development, test, production |
| `PORT` | no | `3000` | integer 1-65535 |
| `LOG_LEVEL` | no | `info` (`silent` in test) | pino level |
| `CORS_ORIGINS` | no | empty (no cross-origin allowed) | comma-separated exact origins; `*` rejected in production |
| `CORS_CREDENTIALS` | no | `false` | boolean; final value depends on the auth spec |
| `TRUST_PROXY` | no | `false` | boolean or hop count; set for ALB in AWS |
| `BODY_LIMIT` | no | `100kb` | JSON body size |
| `SHUTDOWN_TIMEOUT_MS` | no | `10000` | positive integer |

`DATABASE_URL` and JWT settings are added by specs 02 and 03, not here. `.env.example` lists every variable with safe placeholder values only.

## 7. API and response contracts
**Health:** `GET /api/v1/health`, public. `200`:
```json
{ "success": true, "message": "Service is healthy", "data": { "status": "ok", "uptime": 12.3, "timestamp": "ISO-8601" } }
```
Must not expose version details, environment, or config.

**Success:** `{ success: true, message, data, meta? }` (`meta` only for paginated lists).
**Error:** `{ success: false, message, error: { code, details?, requestId } }`.

| Code | HTTP | Use |
|---|---|---|
| `VALIDATION_ERROR` | 400 | schema failure; `details: [{ field, message }]` |
| `UNAUTHENTICATED` | 401 | used from spec 03 |
| `FORBIDDEN` | 403 | used from spec 03 |
| `NOT_FOUND` | 404 | unknown route or resource |
| `CONFLICT` | 409 | duplicates (later specs) |
| `PAYLOAD_TOO_LARGE` | 413 | body over limit |
| `INTERNAL_ERROR` | 500 | anything unexpected |

Malformed JSON body returns 400 `VALIDATION_ERROR`. In production, 500 responses use a generic message and never include stack traces or internal messages. Response header `X-Request-Id` is always set.

## 8. Business and security rules
- Request ID: accept inbound `X-Request-Id` only if it matches a safe pattern (e.g. UUID or 8-64 alphanumeric/dash characters); otherwise generate a UUID.
- Logging redacts `authorization`, `cookie`, `set-cookie`, and body fields named `password`, `token`, `refreshToken`. Request bodies are not logged by default.
- `X-Powered-By` disabled; helmet defaults enabled.
- CORS: only origins listed in `CORS_ORIGINS`; no wildcard with credentials.
- Error handler never leaks stack, SQL, or file paths outside development.
- No secrets in `.env.example`, logs, or error output; `.env` ignored by git.

## 9. Database requirements
None. Prisma and the database arrive in spec 02. Health is liveness only; a DB-aware readiness check is added in spec 02 and must not change this endpoint's contract.

## 10. Authorization
No authentication or authorization in this feature. All foundation endpoints are public; no data endpoints exist yet.

## 11. Edge cases
- Missing/invalid env values at startup. Unknown route, unsupported method on a known route (404 or 405, use one consistently and test it).
- Malformed JSON; body over limit; non-JSON content type on a JSON route.
- Error thrown synchronously and asynchronously in a handler.
- Non-Error values thrown. Validation with unknown extra fields (strip by default; see AC).
- Second SIGTERM during shutdown; open connections at shutdown.
- Inbound `X-Request-Id` that is oversized or contains unsafe characters.

## 12. Acceptance criteria
- AC1. `createApp()` returns an app usable by Supertest without binding a port.
- AC2. `GET /api/v1/health` returns 200 with the contract in section 7, no auth, includes `X-Request-Id`.
- AC3. Unknown route returns 404 with `error.code = NOT_FOUND` in the standard error format.
- AC4. Startup fails with a clear, secret-free message for invalid `PORT`, invalid `NODE_ENV`, or `CORS_ORIGINS=*` in production.
- AC5. Config object is frozen and defaults apply when optional variables are absent.
- AC6. Malformed JSON returns 400 `VALIDATION_ERROR`; oversized body returns 413 `PAYLOAD_TOO_LARGE`.
- AC7. `validate` rejects invalid body, params, and query with 400 and `details` listing field and message; valid input reaches the handler with parsed values; unknown body fields are stripped.
- AC8. A thrown `AppError` returns its status and code; an unexpected error returns 500 `INTERNAL_ERROR`.
- AC9. In production, 500 responses contain no stack or internal message; in development/test the stack is not in the response body either (logged only).
- AC10. Sync and async handler errors both reach the error handler.
- AC11. Every response carries `X-Request-Id`; a valid inbound ID is echoed, an invalid one is replaced.
- AC12. Security headers from helmet are present; `X-Powered-By` is absent.
- AC13. CORS allows a listed origin and does not emit allow-origin for an unlisted origin; preflight works for listed origins.
- AC14. Logs are JSON, include request ID, and redact the fields in section 8 (tested with a captured log stream).
- AC15. SIGTERM triggers graceful shutdown and a forced exit after `SHUTDOWN_TIMEOUT_MS` (unit-tested with injected server/timers).
- AC16. `npm test`, `npm run lint`, and `npm run format:check` all pass on a clean checkout.
- AC17. `.env.example` documents every variable; `.env` is git-ignored; no secrets committed.
- AC18. Selected package versions are recorded in the backend README.

## 13. Out of scope
Prisma, database, migrations, seed; authentication, JWT, roles; login rate limiting; user/employee/department/dashboard/audit features; OpenAPI/Swagger setup (spec 11); Dockerfile and CI; metrics and tracing.

## 14. Open questions (confirm before implementation)
1. Approve the technical decisions in section 5 (notably ESM and Express 5)? Different choices change the plan.
2. 404 vs 405 for unsupported methods: default is 404 (simplest). Acceptable?
3. `CORS_CREDENTIALS` stays configurable here; the real value is decided in the auth spec (cookie vs header tokens). Confirmed?
4. Strip unknown body fields silently (proposed, helps mass-assignment protection) or reject them with 400?