# Test Cases: Backend Foundation (Feature 01)

## Overview

Feature ID: 01 | Name: backend-foundation | Area: backend  
Spec: `.claude/specs/backend/01-backend-foundation.md`  
Test file locations:
- Unit tests: `application/backend/tests/unit/`
- Integration tests: `application/backend/tests/integration/`
- Helpers: `application/backend/tests/helpers/`

---

## Test Case Inventory

### AC1 — createApp() returns an app usable by Supertest without binding a port

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 1.1 | createApp produces an Express app | Integration | `createApp()` returns without error; Supertest can send requests without a listening port |

---

### AC2 — GET /api/v1/health returns 200 with the contract, no auth, includes X-Request-Id

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 2.1 | Health endpoint returns HTTP 200 | Integration | Status code 200 |
| 2.2 | Health response has success:true | Integration | `body.success === true` |
| 2.3 | Health response message is "Service is healthy" | Integration | `body.message === 'Service is healthy'` |
| 2.4 | Health response data.status is "ok" | Integration | `body.data.status === 'ok'` |
| 2.5 | Health response data.uptime is a number | Integration | `typeof body.data.uptime === 'number'` |
| 2.6 | Health response data.timestamp is an ISO-8601 string | Integration | Timestamp matches ISO format and is parseable by Date |
| 2.7 | Health response includes X-Request-Id header | Integration | `x-request-id` header is present and non-empty |
| 2.8 | Health endpoint requires no authentication | Integration | No auth header needed; still returns 200 |
| 2.9 | Health response does not expose version | Integration | Body JSON does not contain "version" key |
| 2.10 | Health response does not expose config | Integration | Body JSON does not contain "NODE_ENV", "PORT", or "env" keys |
| 2.11 | Valid inbound X-Request-Id is echoed | Integration | X-Request-Id header in response matches the sent header value |

---

### AC3 — Unknown route returns 404 with error.code = NOT_FOUND

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 3.1 | Unknown GET route returns 404 | Integration | Status code 404 |
| 3.2 | Unknown route response has success:false | Integration | `body.success === false` |
| 3.3 | Unknown route error code is NOT_FOUND | Integration | `body.error.code === 'NOT_FOUND'` |
| 3.4 | Unknown route response has non-empty message | Integration | `body.message` is a non-empty string |
| 3.5 | Unknown route response includes X-Request-Id header | Integration | `x-request-id` header is present |
| 3.6 | Unknown route includes requestId in error body | Integration | `body.error.requestId` is a string |
| 3.7 | requestId in body matches X-Request-Id header | Integration | `body.error.requestId === x-request-id` header value |
| 3.8 | Unknown POST route also returns 404 | Integration | POST to unknown path returns 404 with NOT_FOUND code |
| 3.9 | Completely unknown path prefix returns 404 | Integration | Path outside /api/v1 returns 404 NOT_FOUND |

---

### AC4 — Startup fails with clear, secret-free message for invalid config

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 4.1 | Invalid PORT causes process.exit(1) | Unit | `process.exit(1)` called; `console.error` message contains "Configuration error" |
| 4.2 | PORT out of range causes process.exit(1) | Unit | Same as above for PORT=99999 |
| 4.3 | Invalid NODE_ENV causes process.exit(1) | Unit | `process.exit(1)` called; message contains "Configuration error" |
| 4.4 | CORS_ORIGINS=* in production causes process.exit(1) | Unit | `process.exit(1)` called; message contains "Configuration error" |
| 4.5 | Error message does not contain secret/input value | Unit | The invalid value itself does not appear in the console.error output |

---

### AC5 — Config object is frozen and defaults apply

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 5.1 | PORT defaults to 3000 | Unit | `config.PORT === 3000` when PORT env var is absent |
| 5.2 | BODY_LIMIT defaults to "100kb" | Unit | `config.BODY_LIMIT === '100kb'` |
| 5.3 | SHUTDOWN_TIMEOUT_MS defaults to 10000 | Unit | `config.SHUTDOWN_TIMEOUT_MS === 10000` |
| 5.4 | CORS_ORIGINS defaults to empty array | Unit | `config.CORS_ORIGINS` deeply equals `[]` |
| 5.5 | CORS_CREDENTIALS defaults to false | Unit | `config.CORS_CREDENTIALS === false` |
| 5.6 | TRUST_PROXY defaults to "false" | Unit | `config.TRUST_PROXY === 'false'` |
| 5.7 | NODE_ENV defaults to "development" | Unit | `config.NODE_ENV === 'development'` when unset |
| 5.8 | LOG_LEVEL defaults to "silent" for NODE_ENV=test | Unit | `config.LOG_LEVEL === 'silent'` |
| 5.9 | LOG_LEVEL defaults to "info" for NODE_ENV=development | Unit | `config.LOG_LEVEL === 'info'` |
| 5.10 | Explicit LOG_LEVEL is respected | Unit | `config.LOG_LEVEL` matches the env var value |
| 5.11 | Config object is frozen | Unit | `Object.isFrozen(config) === true` |
| 5.12 | Mutation of frozen property has no effect | Unit | Attempting `config.PORT = 9999` leaves `config.PORT` unchanged at 3000 |
| 5.13 | CORS_ORIGINS parses comma-separated list | Unit | `'http://a.com,http://b.com'` becomes `['http://a.com', 'http://b.com']` |
| 5.14 | CORS_ORIGINS trims whitespace from each origin | Unit | Spaces around origin strings are trimmed |

---

### AC6 — Malformed JSON returns 400 VALIDATION_ERROR; oversized body returns 413

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 6.1 | Valid JSON body returns 200 and echoes body | Integration | Status 200; `body.received` equals sent payload |
| 6.2 | Empty JSON object body returns 200 | Integration | Status 200; `body.received` equals `{}` |
| 6.3 | Malformed JSON returns 400 | Integration | Status code 400 |
| 6.4 | Malformed JSON returns VALIDATION_ERROR code | Integration | `body.error.code === 'VALIDATION_ERROR'` |
| 6.5 | Malformed JSON message contains "Invalid JSON" | Integration | `body.message` contains "Invalid JSON" |
| 6.6 | Malformed JSON response has success:false | Integration | `body.success === false` |
| 6.7 | Malformed JSON response includes X-Request-Id | Integration | `x-request-id` header is present |
| 6.8 | Oversized body returns 413 | Integration | Status code 413 |
| 6.9 | Oversized body returns PAYLOAD_TOO_LARGE code | Integration | `body.error.code === 'PAYLOAD_TOO_LARGE'` |
| 6.10 | Oversized body response has success:false | Integration | `body.success === false` |

---

### AC7 — validate rejects invalid input with 400 and details; valid input passes; unknown fields stripped

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 7.1 | Valid body passes through | Unit | `next()` called with no arguments |
| 7.2 | Parsed body replaces req.body | Unit | `req.body` is updated with the Zod-parsed value |
| 7.3 | Unknown body fields are stripped | Unit | `req.body` does not contain unknown extra field |
| 7.4 | Missing required body field triggers AppError 400 | Unit | `next(AppError)` with status 400 and code VALIDATION_ERROR |
| 7.5 | Invalid field type included in details | Unit | details array contains entry with `field: 'body.fieldName'` |
| 7.6 | Valid params passes through | Unit | `next()` called with no arguments |
| 7.7 | Invalid params triggers AppError 400 | Unit | details array contains entry with `field: 'params.id'` |
| 7.8 | Valid query passes through | Unit | `next()` called with no arguments |
| 7.9 | Invalid query triggers AppError 400 with details | Unit | details array contains entry with `field: 'query.page'` |
| 7.10 | Errors from body and query are reported together | Unit | details array has entries for both body and query fields |
| 7.11 | No schemas provided passes through unchanged | Unit | `next()` called; `req.body` is unmodified |

---

### AC8 — AppError returns its status and code; unexpected error returns 500 INTERNAL_ERROR

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 8.1 | AppError returns its status code | Unit | `res.status` called with `err.status` |
| 8.2 | AppError returns its code in response body | Unit | `body.error.code === err.code` |
| 8.3 | AppError returns its message in response body | Unit | `body.message === err.message` |
| 8.4 | AppError with details includes details in response | Unit | `body.error.details` equals the details array |
| 8.5 | AppError without details omits details from response | Unit | `body.error` has no `details` key |
| 8.6 | Unexpected Error returns 500 | Unit | `res.status(500)` |
| 8.7 | Unexpected Error returns INTERNAL_ERROR code | Unit | `body.error.code === 'INTERNAL_ERROR'` |
| 8.8 | Non-Error thrown (string) returns 500 | Unit | Status 500, code INTERNAL_ERROR |

---

### AC9 — In production, 500 responses have no stack or internal message; stack never in body

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 9.1 | In test/dev mode, real error message is returned | Unit | `body.message === err.message` |
| 9.2 | In production mode, generic message is returned | Unit | `body.message === 'An unexpected error occurred'` |
| 9.3 | Production message does not leak real error details | Unit | `body.message` does not contain the original error message |
| 9.4 | Stack trace not in response body for AppError | Unit | `body` has no `stack` property; body JSON does not contain stack frames |
| 9.5 | Stack trace not in response body for unexpected errors (test mode) | Unit | `body` has no `stack` or `err.stack` property |
| 9.6 | Stack trace not in response body in production mode | Unit | `body` and `body.error` have no `stack` property |

---

### AC10 — Sync and async handler errors both reach the error handler

This is covered implicitly by AC2, AC3, AC6, AC8, and AC9. The Express 5 app routes async handler errors to the error handler automatically.

---

### AC11 — Every response carries X-Request-Id; valid inbound ID echoed, invalid replaced

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 11.1 | Valid UUID inbound echoed unchanged | Unit | `req.requestId` equals the sent UUID |
| 11.2 | Valid 8-char alphanumeric ID echoed unchanged | Unit | `req.requestId` equals the sent ID |
| 11.3 | Valid 64-char ID echoed unchanged | Unit | `req.requestId` equals the sent ID |
| 11.4 | Valid ID with dashes echoed unchanged | Unit | `req.requestId` equals the sent ID |
| 11.5 | Too-short ID (< 8 chars) replaced with UUID | Unit | `req.requestId` matches UUID pattern; not equal to sent value |
| 11.6 | Too-long ID (> 64 chars) replaced with UUID | Unit | `req.requestId` matches UUID pattern |
| 11.7 | ID with spaces replaced with UUID | Unit | `req.requestId` matches UUID pattern |
| 11.8 | ID with angle brackets replaced with UUID | Unit | `req.requestId` matches UUID pattern |
| 11.9 | ID with null bytes replaced with UUID | Unit | `req.requestId` matches UUID pattern |
| 11.10 | No inbound header generates UUID | Unit | `req.requestId` matches UUID pattern |
| 11.11 | Replacement ID echoed in X-Request-Id header | Unit | `res.setHeader('X-Request-Id', ...)` called with invalid-ID replacement |
| 11.12 | X-Request-Id always set in response | Unit | `res.setHeader` always called with 'X-Request-Id' |

---

### AC12 — Security headers from helmet present; X-Powered-By absent

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 12.1 | X-Powered-By header is absent | Integration | `x-powered-by` is undefined in response headers |
| 12.2 | X-Content-Type-Options header is present | Integration | `x-content-type-options === 'nosniff'` |
| 12.3 | X-Frame-Options or Content-Security-Policy is present | Integration | At least one of these headers is defined |
| 12.4 | X-XSS-Protection or Strict-Transport-Security is present | Integration | At least one of these headers is defined |
| 12.5 | At least 3 helmet security headers are present in total | Integration | Count of known helmet headers in response >= 3 |

---

### AC13 — CORS allows listed origin; no Allow-Origin for unlisted origin; preflight works

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 13.1 | Listed origin gets Access-Control-Allow-Origin set | Integration | Header value equals the sent Origin |
| 13.2 | Listed origin does not get wildcard Allow-Origin | Integration | `access-control-allow-origin !== '*'` |
| 13.3 | Unlisted origin gets no Access-Control-Allow-Origin | Integration | Header is undefined |
| 13.4 | Request still completes for unlisted origin (no server-side block) | Integration | Server responds; header is simply absent |
| 13.5 | No Origin header request returns 200 (same-origin) | Integration | Status 200 |
| 13.6 | No Origin header gets no Access-Control-Allow-Origin | Integration | Header is undefined |
| 13.7 | Preflight OPTIONS from listed origin returns 2xx | Integration | Status between 200–299 |
| 13.8 | Preflight response has Allow-Origin for listed origin | Integration | Header equals the sent Origin |
| 13.9 | Access-Control-Allow-Origin is never wildcard * for any request | Integration | All three scenarios (listed, unlisted, no origin) produce no wildcard header |

---

### AC14 — Logs are JSON, include request ID, redact sensitive fields

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 14.1 | Logger output is valid JSON | Unit | Captured log entry is a parsed object (no JSON.parse error) |
| 14.2 | Log entry includes message | Unit | `logs[0].msg` equals the logged string |
| 14.3 | Log entry includes a numeric timestamp | Unit | `logs[0].time` is a number |
| 14.4 | authorization header is redacted | Unit | `req.headers.authorization === '[REDACTED]'` |
| 14.5 | Authorization value is not in log output | Unit | Serialized log does not contain the secret value |
| 14.6 | cookie header is redacted | Unit | `req.headers.cookie === '[REDACTED]'` |
| 14.7 | Nested password field is redacted | Unit | `user.password === '[REDACTED]'` |
| 14.8 | Password value is not in log output | Unit | Serialized log does not contain the plaintext password |
| 14.9 | Nested token field is redacted | Unit | `session.token === '[REDACTED]'` |
| 14.10 | Nested refreshToken field is redacted | Unit | `auth.refreshToken === '[REDACTED]'` |
| 14.11 | Non-sensitive fields are not redacted | Unit | `user.id` and `user.email` retain their original values |

---

### AC15 — SIGTERM triggers graceful shutdown; forced exit after SHUTDOWN_TIMEOUT_MS

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| 15.1 | SIGTERM handler is registered | Unit | `handlers['SIGTERM']` is a function after `createShutdownHandler` |
| 15.2 | SIGINT handler is registered | Unit | `handlers['SIGINT']` is a function after `createShutdownHandler` |
| 15.3 | SIGTERM calls server.close | Unit | `server.close` is called once |
| 15.4 | process.exit(0) called after server.close callback fires | Unit | `process.exit(0)` is called after the close callback |
| 15.5 | process.exit not called before close callback fires | Unit | `process.exit` is not called until close callback runs |
| 15.6 | SIGINT calls server.close | Unit | `server.close` is called once |
| 15.7 | process.exit(0) called after SIGINT close callback | Unit | `process.exit(0)` after close callback fires |
| 15.8 | Forced process.exit(1) after timeoutMs with no close callback | Unit | `process.exit(1)` after fake timers advanced past timeout |
| 15.9 | No forced exit before timeout elapses | Unit | `process.exit` not called before full timeout |
| 15.10 | Second SIGTERM is ignored | Unit | `server.close` called only once after two SIGTERM signals |
| 15.11 | SIGTERM then SIGINT is idempotent | Unit | `server.close` called only once |

---

### AppError class (supports AC8)

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| A.1 | Constructor sets status, code, message, name | Unit | Fields match constructor arguments; `name === 'AppError'` |
| A.2 | Constructor sets details when provided | Unit | `err.details` equals the provided details array |
| A.3 | Constructor defaults details to null | Unit | `err.details === null` when not provided |
| A.4 | AppError is instanceof Error | Unit | `err instanceof Error === true` |
| A.5 | AppError is instanceof AppError | Unit | `err instanceof AppError === true` |
| A.6 | AppError has a stack trace | Unit | `err.stack` is defined |
| A.7 | createValidationError produces 400 VALIDATION_ERROR | Unit | `status=400`, `code='VALIDATION_ERROR'` |
| A.8 | createNotFoundError produces 404 NOT_FOUND | Unit | `status=404`, `code='NOT_FOUND'` |
| A.9 | createNotFoundError default message | Unit | Message is "The requested resource was not found" |
| A.10 | createConflictError produces 409 CONFLICT | Unit | `status=409`, `code='CONFLICT'` |
| A.11 | createUnauthenticatedError produces 401 UNAUTHENTICATED | Unit | `status=401`, `code='UNAUTHENTICATED'` |
| A.12 | createForbiddenError produces 403 FORBIDDEN | Unit | `status=403`, `code='FORBIDDEN'` |

---

### Response helpers (supports AC2, AC3, AC8)

| # | Test Case Name | Type | Expected Result |
|---|---|---|---|
| R.1 | sendSuccess defaults to 200 | Unit | `res.status(200)` |
| R.2 | sendSuccess uses custom statusCode | Unit | `res.status(201)` when statusCode=201 |
| R.3 | sendSuccess sets success:true | Unit | `body.success === true` |
| R.4 | sendSuccess includes message and data | Unit | Body contains both fields |
| R.5 | sendSuccess defaults data to null | Unit | `body.data === null` when not provided |
| R.6 | sendSuccess includes meta when provided | Unit | `body.meta` equals the provided meta object |
| R.7 | sendSuccess omits meta when not provided | Unit | `body` has no `meta` key |
| R.8 | sendSuccess omits meta when undefined | Unit | `body` has no `meta` key |
| R.9 | sendError returns specified status | Unit | `res.status(404)` when status=404 |
| R.10 | sendError sets success:false | Unit | `body.success === false` |
| R.11 | sendError includes message and error.code | Unit | Both fields present in body |
| R.12 | sendError includes details when provided | Unit | `body.error.details` equals the array |
| R.13 | sendError omits details when not provided | Unit | `body.error` has no `details` key |
| R.14 | sendError omits details when null | Unit | `body.error` has no `details` key |
| R.15 | sendError includes requestId when provided | Unit | `body.error.requestId` equals the value |
| R.16 | sendError omits requestId when not provided | Unit | `body.error` has no `requestId` key |

---

## Execution

```bash
# Run all tests
cd application/backend
npm test

# Run a specific test file
npx vitest run tests/unit/appError.test.js

# Run with coverage
npm run test:coverage
```

## Coverage Summary

| Area | Files covered | ACs covered |
|---|---|---|
| AppError class | `tests/unit/appError.test.js` | AC8, AC10 |
| Response helpers | `tests/unit/response.test.js` | AC2, AC3, AC8 |
| requestId middleware | `tests/unit/requestId.test.js` | AC11 |
| validate middleware | `tests/unit/validate.test.js` | AC7 |
| errorHandler middleware | `tests/unit/errorHandler.test.js` | AC8, AC9 |
| Logger redaction | `tests/unit/logger.test.js` | AC14 |
| Graceful shutdown | `tests/unit/shutdown.test.js` | AC15 |
| Config validation | `tests/unit/config.test.js` | AC4, AC5 |
| Health endpoint | `tests/integration/health.test.js` | AC1, AC2, AC11 |
| 404 handler | `tests/integration/notFound.test.js` | AC3, AC11 |
| Body parsing | `tests/integration/bodyParsing.test.js` | AC6 |
| Security headers | `tests/integration/security.test.js` | AC12 |
| CORS | `tests/integration/cors.test.js` | AC13 |
