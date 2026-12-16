# Backend CLAUDE.md (application/backend)

Backend of the Employee Management Platform. Shared rules (git, workflow) live in the root CLAUDE.md; this file is backend-specific.

## Stack
Node.js, Express, JavaScript (no TypeScript without approval), PostgreSQL, Prisma, REST `/api/v1`, JWT, bcrypt, Supertest, OpenAPI/Swagger. Must run fully locally; no AWS dependency.
Test runner, validation library, linter and formatter are chosen in the foundation spec. Do not choose them elsewhere.

## Structure
`src/{config,controllers,routes,services,middleware,validators,utils,constants}`, `app.js`, `server.js`; `prisma/`; `tests/{unit,integration,helpers}`.
- Routes: endpoints and middleware only.
- Controllers: HTTP in/out, delegate to services.
- Services: business rules, Prisma access, transactions.
- Validators: body, params, query.
- No extra layers (e.g. repositories) unless a concrete problem requires it.

## Rules
1. Work only from approved specs and plans (`.claude/specs/`, `.claude/plans/`). Never invent requirements, expand scope, or edit them. If anything is ambiguous, contradictory or unresolved, stop and ask.
2. Adding a package needs a stated reason and approval.
3. Do not decide JWT storage, refresh, rotation, revocation or logout behaviour. Implement only what the auth spec defines; if silent, ask.
4. No unrelated changes to frontend, infra or DevOps files.

## Roles
- ADMIN: full access (users, employees, departments, dashboard).
- HR: view/create/update/search employees, view departments, dashboard. Never ADMIN-only operations.
- Enforce in backend middleware or services. Never trust the frontend.

## Security
- bcrypt hashing; never return `passwordHash` or secrets.
- Validate all input; whitelist fields (no mass assignment, protect role and status).
- Prisma safe APIs only; no string-built SQL.
- Configure CORS and security headers; rate-limit login.
- No secrets in code or logs; commit `.env.example` only. Never log passwords, tokens or unnecessary PII.
- Safe error messages; no stack traces in production.

## Database
- Schema changes via Prisma migrations only. Never edit an applied migration; add a new one. Ask before `migrate reset` or any destructive DB command.
- Use FKs, unique constraints, and indexes based on real queries. Define delete behaviour deliberately; prefer deactivation where auditability matters.
- Use transactions for multi-step operations. Write audit logs in the same transaction where practical.
- Synthetic data only. Tests must refuse to run unless the DB URL targets a dedicated test database.

## API
Responses:
```json
{ "success": true, "message": "...", "data": {}, "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
{ "success": false, "message": "...", "error": { "code": "ERROR_CODE", "details": [{ "field": "email", "message": "..." }] } }
```
`meta` only on paginated lists (enforce a default and maximum `limit`); `details` only for validation errors.
- Centralized error handling and correct status codes (validation, auth, authorization, conflict, server).
- Document every endpoint in OpenAPI.

## Testing
Every feature needs unit, integration and security tests derived from acceptance criteria, including negative cases: unauthenticated, wrong role, invalid or expired token, invalid input, duplicates, protected-field tampering, sensitive data exposure. Use synthetic fixtures with consistent cleanup.

## Commands
```bash
# install: npm install | dev: npm run dev | test: npm test
# lint: npm run lint | format: npm run format
# migrate: npx prisma migrate dev | seed: npx prisma db seed
```
Placeholders; finalize in the foundation feature.

## Workflow
1. Read the spec and plan, then inspect existing code.
2. Write tests, run them, and confirm they fail for the expected reasons.
3. Implement, then run tests, lint and format.
4. Review security and edge cases.
5. Commit to the feature branch only (`feature/NN-name` from latest `develop-backend`). Never push or merge to shared branches; the human opens and merges the PR.
6. Never claim tests passed unless actually run.

## Completion report
Concise and factual: implementation summary, files changed, DB and API changes, tests written and results, lint results, known issues, suggested PR title and description. Separate done from pending.