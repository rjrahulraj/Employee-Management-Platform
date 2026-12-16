# Spec 11 — API Documentation and Hardening

## Metadata
- Feature: 11
- Branch: `feature/11-api-documentation-and-hardening`
- Depends on: Features 01–10
- Specs: `.claude/specs/backend/11-api-documentation-and-hardening.md`
- Plan: `.claude/plans/backend/11-api-documentation-and-hardening.md`

## Objective
Document the implemented API with OpenAPI and review the backend for security, configuration, error-handling, and operational gaps. Harden existing implementations without duplicating or breaking earlier features.

## Scope

### 1. OpenAPI documentation
- Provide an OpenAPI 3.1 specification covering all implemented `/api/v1` endpoints.
- Expose:
  - `GET /api/v1/openapi.json` — machine-readable specification.
  - `GET /api/docs` — interactive Swagger UI.
- Document request parameters, request bodies, validation rules, response schemas, status codes, authentication, authorization, and common errors.
- Document the standard response formats:
  - Success: `{ success: true, message, data, meta? }`
  - Error: `{ success: false, message, error: { code, details?, requestId } }`
- Document bearer access-token authentication and the refresh-token cookie flow.
- Document role requirements for each protected endpoint.
- Keep documentation consistent with actual routes, validators, and response behavior.
- Do not document endpoints or fields that are not implemented.
- Avoid exposing internal implementation details or secrets in the specification.

### 2. Security hardening review
Inspect existing code and close gaps in the following areas:

- **HTTP security:** Helmet and appropriate security headers.
- **CORS:** explicit allowed origins, credentials only where required, no wildcard with credentials.
- **Input validation:** all external input validated with existing Zod schemas; reject invalid input consistently.
- **Request limits:** configure reasonable JSON and URL-encoded body size limits.
- **Rate limiting:** ensure authentication-sensitive endpoints have appropriate limits; add a general API limit only if needed.
- **Authentication:** verify protected routes consistently use existing authentication and role middleware.
- **Cookies:** preserve HttpOnly, Secure in production, and configured SameSite behavior.
- **Error handling:** prevent stack traces, database errors, and internal details from reaching clients.
- **Logging:** ensure Pino redacts authorization headers, cookies, passwords, tokens, and other secrets.
- **Configuration:** validate required environment variables and reject unsafe production configuration at startup.
- **Request IDs:** ensure errors and request logs consistently include the request ID.
- **Database access:** use Prisma safely; avoid leaking raw query errors or sensitive records.

Reuse existing middleware and configuration wherever possible. Do not add duplicate security layers without a clear reason.

### 3. Health endpoints
Inspect existing health-check functionality. If missing, add:

- `GET /health/live` — confirms the process is running; no database dependency.
- `GET /health/ready` — verifies the application can reach the database.

Health responses must not expose credentials, connection strings, internal errors, or infrastructure details. Readiness should return an appropriate non-success status when the database is unavailable.

### 4. Production configuration and operations
- Document required and optional environment variables.
- Provide or update `.env.example` with safe placeholders only.
- Ensure production startup fails when required secrets or unsafe security settings are detected.
- Ensure development and test configurations remain usable.
- Confirm logs do not expose secrets or sensitive personal data.
- Document how to run the server, tests, and access API documentation.

## API and behavior requirements
- Preserve the existing `/api/v1` route structure.
- Do not change established request or response contracts unless a verified security defect requires it.
- Any necessary breaking change must be identified and justified.
- Swagger UI and the OpenAPI JSON endpoint must follow the project's documentation exposure policy.
- Use the existing authentication conventions in the OpenAPI security schemes.
- Health endpoints must not require user authentication.
- Health endpoints must not reveal detailed exception messages.

## Acceptance criteria
- Every implemented API endpoint is represented accurately in OpenAPI.
- Swagger UI loads the generated or maintained specification successfully.
- Authentication, refresh-cookie behavior, and role restrictions are documented.
- Existing security controls are verified and missing protections are added.
- Sensitive values are redacted from logs and never returned in API errors.
- Invalid production configuration prevents startup.
- Health and readiness endpoints behave correctly.
- Existing feature tests continue to pass.
- New tests cover documentation availability and hardening behavior.
- No duplicate routes, middleware, configuration, or database models are introduced.

## Out of scope
- New business features or API endpoints unrelated to documentation and hardening.
- Rewriting existing authentication, user, department, employee, dashboard, or audit functionality.
- Frontend integration.
- Deployment pipelines, cloud infrastructure, WAF, SIEM, or external monitoring services.
- Adding Redis or distributed rate limiting unless explicitly required by the existing deployment architecture.

## Implementation constraints
- Inspect the current repository before changing anything.
- Follow Features 01 and 02 for architecture and conventions.
- Reuse existing dependencies and utilities where possible.
- Do not modify already-applied migrations.
- Do not weaken existing security controls to make tests pass.
- Keep changes backward-compatible wherever possible.
