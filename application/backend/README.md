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
| vitest | 2.1.9 |
| supertest | 7.3.2 |

(Exact versions are in `package-lock.json`. Recorded above after `npm install`.)

## Setup

**Prerequisites:** Node.js 24.x (use `.nvmrc` with nvm), npm 11.x.

```bash
# Clone the repository and enter the backend directory
cd application/backend

# Install dependencies
npm install

# Copy the example environment file and edit as needed
cp .env.example .env
# Edit .env with your local settings (PORT, LOG_LEVEL, CORS_ORIGINS, etc.)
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

**Security notes:**
- Never commit `.env` (it is git-ignored).
- `CORS_ORIGINS=*` is rejected in production at startup.
- No secrets belong in `.env.example`; it contains only safe placeholder values.

## Folder Structure

```
application/backend/
├── src/
│   ├── app.js                  # createApp() — builds Express app without binding
│   ├── server.js               # Binds the port and registers shutdown handlers
│   ├── config/
│   │   └── index.js            # Env schema (Zod), validated frozen config object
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
│   ├── services/               # Business logic (populated by later features)
│   ├── utils/
│   │   ├── AppError.js         # AppError class + factory helpers
│   │   ├── response.js         # sendSuccess / sendError helpers
│   │   ├── logger.js           # Singleton pino logger with redaction
│   │   └── shutdown.js         # Graceful shutdown handler
│   └── validators/             # Zod validators (populated by later features)
├── prisma/                     # Added by spec 02
├── tests/                      # Added by spec 01 test suite
│   ├── unit/
│   ├── integration/
│   └── helpers/
├── .env.example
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

## Health Check

```
GET /api/v1/health
```

Returns `200` with `{ status: "ok", uptime, timestamp }`. No auth required. Suitable for ALB liveness checks.
