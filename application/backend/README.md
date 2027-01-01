# Employee Management Platform — Backend

Express.js REST API. Part of the Employee Management Platform.

## Stack

| Package | Version |
|---|---|
| Node.js | 24.x (see .nvmrc) |
| express | 5.3.0 |
| zod | 3.25.76 |
| helmet | 8.3.1 |
| cors | 2.8.6 |
| pino | 9.14.0 |
| pino-http | 10.5.0 |
| dotenv | 16.6.1 |
| prisma | 8.x |
| @prisma/client | 7.x |
| bcryptjs | 3.x |
| jose | 5.10.0 |
| cookie-parser | 1.4.7 |
| vitest | 2.1.9 |
| supertest | 7.3.2 |

(Exact versions are in `package-lock.json`. Recorded above after `npm install`.)

## Setup

**Prerequisites:** Node.js 24.x (use `.nvmrc` with nvm), npm 11.x, Docker (for PostgreSQL).

```bash
# Clone the repository and enter the backend directory
cd application/backend

# Install dependencies
npm install

# Copy the example environment file and edit as needed
cp .env.example .env
# Edit .env — set DATABASE_URL to your local PostgreSQL connection string

# Start the database (from application/ directory)
docker compose up -d

# Run database migrations
npm run db:migrate

# (Optional) Seed the database with sample data
# Copy and set seed credentials first
# SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD=... SEED_HR_EMAIL=hr@example.com SEED_HR_PASSWORD=... npm run db:seed
```

## Test Database Setup

```bash
# Copy the test environment example and configure it
cp .env.test.example .env.test
# Edit .env.test — DATABASE_URL must end with _test

# Apply migrations to the test database
npm run db:test:setup
```

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start server with hot-reload (node --watch) |
| `npm start` | Start server for production |
| `npm test` | Run all tests once (Vitest) |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run lint` | Lint source files with ESLint |
| `npm run format` | Format source and test files with Prettier |
| `npm run format:check` | Check formatting without writing changes |
| `npm run db:generate` | Regenerate Prisma client from schema |
| `npm run db:migrate` | Create and apply a new migration (dev) |
| `npm run db:migrate:deploy` | Apply pending migrations (CI/production) |
| `npm run db:seed` | Seed the database with sample data |
| `npm run db:reset` | Reset and re-migrate the database (destructive) |
| `npm run db:test:setup` | Apply migrations to the test database |

## Environment Variables

All variables are documented in `.env.example`. Copy it to `.env` for local development.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Runtime environment: `development`, `test`, `production` |
| `PORT` | No | `3000` | HTTP port to listen on (1–65535) |
| `LOG_LEVEL` | No | `info` (`silent` in test) | Pino log level |
| `CORS_ORIGINS` | No | _(empty)_ | Comma-separated allowed origins; empty = no cross-origin |
| `CORS_CREDENTIALS` | No | `false` | Allow credentials in CORS responses |
| `TRUST_PROXY` | No | `false` | `false`, `true` or a hop count; other values stop startup, as does `true` or a hop count above 5 in production. Use the hop count (`1` for a single ALB), see Security notes |
| `BODY_LIMIT` | No | `100kb` | Maximum JSON request body size |
| `SHUTDOWN_TIMEOUT_MS` | No | `10000` | Milliseconds before forced exit on shutdown |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string (`postgresql://...`) |
| `BCRYPT_ROUNDS` | No | `12` | bcrypt work factor for password hashing (10–15) |
| `JWT_ACCESS_SECRET` | **Yes** | — | HS256 signing secret for access tokens; at least 32 bytes, never the `.env.example` placeholder |
| `JWT_ISSUER` | No | `employee-platform-api` | `iss` claim on access tokens |
| `JWT_AUDIENCE` | No | `employee-platform-web` | `aud` claim on access tokens |
| `ACCESS_TOKEN_TTL` | No | `15m` | Access-token lifetime, `<n>s\|m\|h`, between 60s and 1h |
| `REFRESH_TOKEN_TTL_DAYS` | No | `7` | Absolute refresh-token session lifetime in days (1–30) |
| `ACCESS_COOKIE_NAME` | No | `accessToken` | Name of the access-token cookie |
| `REFRESH_COOKIE_NAME` | No | `refreshToken` | Name of the refresh-token cookie |
| `COOKIE_SECURE` | No | `true` in production, else `false` | Sets the cookie `Secure` attribute. Only `true` or `false`; other values stop startup, as does `false` in production |
| `COOKIE_SAME_SITE` | No | `strict` | Cookie `SameSite`; `strict` or `lax` only (`none` is rejected) |
| `AUTH_RATE_LIMIT_WINDOW_MINUTES` | No | `15` | Rate-limit window for login and refresh, in minutes (1–1440) |
| `LOGIN_RATE_LIMIT_MAX` | No | `10` | Login requests allowed per IP per window |
| `REFRESH_RATE_LIMIT_MAX` | No | `30` | Refresh requests allowed per IP per window |
| `API_DOCS_ENABLED` | No | `false` in production, else `true` | Serves the API documentation. Only `true` or `false`; other values stop startup |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | For seeding | — | Administrator account created by `npm run db:seed` |
| `SEED_HR_EMAIL`, `SEED_HR_PASSWORD` | For seeding | — | HR account created by `npm run db:seed` |

**Production restrictions:** startup is aborted by `CORS_ORIGINS=*`,
`COOKIE_SECURE=false`, `TRUST_PROXY=true`, a `TRUST_PROXY` hop count above 5 or
a placeholder or short `JWT_ACCESS_SECRET`. API documentation stays off unless `API_DOCS_ENABLED=true`.
`.env` files are not loaded when `NODE_ENV=production`.

**Security notes:**
- Never commit `.env` or `.env.test` (both are git-ignored).
- `CORS_ORIGINS=*` is rejected in production at startup.
- Behind a proxy, set `TRUST_PROXY` to the number of proxy hops (`1` for a
  single ALB). `TRUST_PROXY=true` trusts every `X-Forwarded-For` entry, so
  clients can spoof their IP address and bypass rate limiting; it is allowed in
  development and test only. The same applies to a hop count larger than the
  real proxy chain, so production rejects values above 5.
- In test mode, `DATABASE_URL` must target a database whose name ends with `_test`.
- No secrets belong in `.env.example`; it contains only safe placeholder values.

## Authentication and Authorization (Feature 03)

Both the access token (JWT, 15 min default) and the refresh token (opaque,
256-bit, rotating) travel as **HttpOnly cookies** — never in response
bodies or JS-readable storage. The access cookie is scoped to `/`; the
refresh cookie is scoped to `/api/v1/auth` so it is only ever sent to the
auth endpoints (see Login and Logout below). Only the SHA-256 hash of a
refresh token is ever persisted (`refresh_tokens` table); rotating a token
revokes the old one and links it to its successor, and reuse of an
already-rotated or revoked token revokes its entire family, forcing
re-login.

- `authenticate` reads the access cookie only (the `Authorization` header is
  ignored) and loads the current user fresh from the DB on every request, so
  role or status changes apply immediately without re-login.
- `authorizeRoles(...roles)` enforces role-based access; calling it with no
  roles or an unknown role throws at setup time (fail closed).
- `csrfProtection` requires a custom `X-Requested-With: XMLHttpRequest`
  header on every unsafe-method (`POST`/`PUT`/`PATCH`/`DELETE`) request, and
  — when an `Origin` header is present — that it match the API's own origin
  or be listed in `CORS_ORIGINS`. The frontend must send this header plus
  `credentials: include` on every mutating request. It is mounted for all of
  `/api/v1` in `src/routes/index.js`, so feature routers do not add it again.
- For local development with a separate frontend origin (e.g. the Vite dev
  server), set `CORS_ORIGINS` to that origin (and `CORS_CREDENTIALS=true`)
  so both CORS and the CSRF origin check pass.

## Login and Logout (Feature 04)

All paths are under `/api/v1/auth`. `POST` requests need the
`X-Requested-With: XMLHttpRequest` header. Tokens are only ever sent as
cookies, never in response bodies.

| Endpoint | Requires | Success (`200`) |
|---|---|---|
| `POST /login` | `{ "email", "password" }` | Sets both cookies; `data.user` is `{ id, email, role }` |
| `POST /refresh` | Refresh cookie | Sets a new access cookie and rotates the refresh cookie; `data` is `null` |
| `POST /logout` | Nothing | Revokes the current session and clears both cookies; always succeeds, even without a valid cookie |
| `GET /me` | Access cookie | `data` is `{ id, email, role }` |

- Wrong email, wrong password and inactive account all return the same
  `401 INVALID_CREDENTIALS`. Every refresh failure returns
  `401 UNAUTHENTICATED`.
- Login and refresh are rate limited per IP and return
  `429 RATE_LIMIT_EXCEEDED`. Counters are held in memory, so they are per
  server instance and reset on restart. Behind a proxy or load balancer, set
  `TRUST_PROXY` to the hop count or all clients share one limit.
- An access token issued before logout stays valid until it expires.

## User Management (Feature 05)

All paths are under `/api/v1/users` and require the `ADMIN` role. `POST` and
`PATCH` requests need the `X-Requested-With: XMLHttpRequest` header.

A public user is `{ id, name, email, role, isActive, createdAt, updatedAt }`.

| Endpoint | Input | Success |
|---|---|---|
| `POST /` | `{ "name", "email", "password", "role" }` | `201`; `data` is the new user |
| `GET /` | Query `page` (default 1), `limit` (default 10, max 100), `search` | `200`; `data` is an array of users, with `meta` |
| `GET /:id` | — | `200`; `data` is the user |
| `PATCH /:id` | At least one of `name`, `email`, `role` | `200`; `data` is the updated user |
| `PATCH /:id/status` | `{ "isActive": true \| false }` | `200`; `data` is the updated user |

- `name` is 1–100 characters. `role` is `ADMIN` or `HR`.
- Passwords need at least 12 characters and at most 72 UTF-8 bytes, with an
  uppercase letter, a lowercase letter, a digit and a symbol.
- Unsupported body fields are rejected with `400 VALIDATION_ERROR`.
- `search` is a case-insensitive partial match on email; `%` and `_` are
  ordinary characters.
- `409 CONFLICT` is returned for a duplicate email, self-deactivation, and any
  change that would leave no active administrator.
- A role change or deactivation revokes the user's refresh sessions in the same
  transaction. Repeating the current role or status changes nothing.
- Users cannot be deleted; deactivate them instead.

## API Documentation (Feature 11)

With the server running (`npm run dev`):

| URL | Content |
|---|---|
| `http://localhost:3000/api/docs` | Swagger UI |
| `http://localhost:3000/api/v1/openapi.json` | OpenAPI 3.1 document |

Both are public and enabled by default in development and test. In production
they answer `404` unless `API_DOCS_ENABLED=true`.

To try protected endpoints in Swagger UI, call `POST /api/v1/auth/login` first;
the browser then sends the cookies itself. Select the `X-Requested-With` value on
`POST` and `PATCH` operations.

The document is maintained by hand in `src/docs/`. Update it together with any
change to a route, validator or response.

## Migration Rules

- Schema changes go through Prisma migrations only. Never edit an applied migration.
- Add a new migration for each schema change: `npm run db:migrate`.
- The initial migration (`20241201000000_init`) includes manual CHECK constraints for email lowercase enforcement, which are invisible to Prisma drift detection but enforced at the DB level.
- Use `npm run db:reset` only in development; never against staging or production.

## Folder Structure

```
application/backend/
├── src/
│   ├── app.js                  # createApp() — builds Express app without binding
│   ├── server.js               # Binds the port and registers shutdown handlers
│   ├── config/
│   │   ├── index.js            # Env schema (Zod), validated frozen config object
│   │   └── prisma.js           # Shared PrismaClient singleton
│   ├── constants/
│   │   ├── errorCodes.js       # ERROR_CODES enum
│   │   └── httpStatus.js       # HTTP_STATUS enum
│   ├── controllers/
│   │   └── health.controller.js
│   ├── docs/                   # OpenAPI 3.1 document
│   │   ├── openapi.js          # Assembles the document
│   │   ├── schemas.js          # Request and response schemas
│   │   ├── helpers.js          # Shared responses, errors and access rules
│   │   └── paths/              # Operations, one file per feature
│   ├── middleware/
│   │   ├── requestId.js        # Assigns/validates X-Request-Id
│   │   ├── requestLogger.js    # pino-http structured logging
│   │   ├── security.js         # helmet + CORS
│   │   ├── validate.js         # Zod-based body/params/query validator
│   │   ├── notFound.js         # 404 catch-all
│   │   └── errorHandler.js     # Centralized 4-param error handler
│   ├── routes/
│   │   ├── index.js            # Mounts feature routers under /api/v1
│   │   ├── docs.routes.js      # Swagger UI and openapi.json
│   │   └── health.routes.js
│   ├── services/
│   │   └── health.service.js   # DB readiness check
│   ├── utils/
│   │   ├── AppError.js         # AppError class + factory helpers
│   │   ├── prismaErrors.js     # Maps Prisma errors to safe AppErrors
│   │   ├── response.js         # sendSuccess / sendError helpers
│   │   ├── logger.js           # Singleton pino logger with redaction
│   │   └── shutdown.js         # Graceful shutdown handler (with Prisma disconnect)
│   └── validators/             # Zod validators (populated by later features)
├── prisma/
│   ├── schema.prisma           # Prisma schema (models, enums)
│   ├── seed.js                 # Database seeder (reads SEED_* from env)
│   └── migrations/
│       ├── migration_lock.toml
│       └── 20241201000000_init/
│           └── migration.sql
├── tests/
│   ├── unit/
│   ├── integration/
│   └── helpers/
│       ├── db.js               # resetDb() helper with test-DB guard
│       └── globalSetup.js      # Vitest global setup: applies migrations
├── .env.example
├── .env.test.example
├── .gitignore
├── .nvmrc
├── .prettierrc
├── .prettierignore
├── eslint.config.js
├── package.json
├── vitest.config.js
└── README.md
```

## Conventions for Adding a Feature

1. Create a Zod schema in `src/validators/<feature>.validator.js`.
2. Add routes in `src/routes/<feature>.routes.js` and register them in `src/routes/index.js`.
3. Add a controller in `src/controllers/<feature>.controller.js` — HTTP handling only.
4. Add business logic in `src/services/<feature>.service.js` — Prisma access, transactions.
5. Use `validate({ body, params, query })` middleware to validate requests.
6. Use `sendSuccess` / `sendError` or throw `AppError` from factory helpers.
7. All new env variables must be added to `src/config/index.js` schema and `.env.example`.
8. Add unit tests in `tests/unit/` and integration tests in `tests/integration/`.

## API Response Shapes

**Success:**
```json
{ "success": true, "message": "...", "data": {}, "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
```
(`meta` only on paginated list responses.)

**Error:**
```json
{ "success": false, "message": "...", "error": { "code": "ERROR_CODE", "details": [{ "field": "email", "message": "..." }], "requestId": "uuid" } }
```
(`details` only for validation errors.)

## Health Checks

```
GET /api/v1/health
```
Returns `200` with `{ status: "ok", uptime, timestamp }`. No auth required. Suitable for ALB liveness checks.

```
GET /api/v1/health/ready
```
Returns `200` with `{ status: "ready" }` when the database is reachable. Returns `503` when the DB is unavailable or times out (2 s timeout). Suitable for ALB readiness checks.

`GET /health/live` and `GET /health/ready` are unversioned aliases of the two
endpoints above, with the same behaviour and response bodies.
