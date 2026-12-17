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
| `TRUST_PROXY` | No | `false` | Set to `true` or hop count behind an ALB |
| `BODY_LIMIT` | No | `100kb` | Maximum JSON request body size |
| `SHUTDOWN_TIMEOUT_MS` | No | `10000` | Milliseconds before forced exit on shutdown |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string (`postgresql://...`) |
| `BCRYPT_ROUNDS` | No | `12` | bcrypt work factor for password hashing (10–15) |

**Security notes:**
- Never commit `.env` or `.env.test` (both are git-ignored).
- `CORS_ORIGINS=*` is rejected in production at startup.
- In test mode, `DATABASE_URL` must target a database whose name ends with `_test`.
- No secrets belong in `.env.example`; it contains only safe placeholder values.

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
│   ├── middleware/
│   │   ├── requestId.js        # Assigns/validates X-Request-Id
│   │   ├── requestLogger.js    # pino-http structured logging
│   │   ├── security.js         # helmet + CORS
│   │   ├── validate.js         # Zod-based body/params/query validator
│   │   ├── notFound.js         # 404 catch-all
│   │   └── errorHandler.js     # Centralized 4-param error handler
│   ├── routes/
│   │   ├── index.js            # Mounts feature routers under /api/v1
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
