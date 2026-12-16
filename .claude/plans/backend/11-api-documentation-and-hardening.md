# Plan 11 — API Documentation and Hardening: Implementation Plan

## Objective
Implement accurate OpenAPI documentation, audit existing backend security controls, fix verified gaps, and add operational health checks where missing.

## 1. Repository inspection
- Inspect package dependencies, app entry point, route registration, middleware, config, error handling, logging, and tests.
- Review all routes and validators from Features 01–10.
- Check existing health endpoints and documentation tooling.
- Identify existing security controls before adding anything.
- Record gaps and avoid duplicate implementations.

## 2. OpenAPI implementation
- Choose a documentation approach compatible with the current dependencies and Express setup.
- Prefer existing OpenAPI or Swagger dependencies if already installed.
- Create or update the OpenAPI specification.
- Document all implemented endpoints, schemas, query parameters, status codes, and common errors.
- Add bearer-token and refresh-cookie security documentation.
- Include role requirements and authentication behavior.
- Register:
  - `GET /api/v1/openapi.json`
  - `GET /api/docs`
- Ensure the specification is valid and Swagger UI can load it.
- Keep the specification synchronized with actual implementation.

Suggested files, adapted to the existing structure:
- `src/docs/openapi.js` or `src/docs/openapi.yaml`
- `src/routes/docs.routes.js`
- Documentation-related tests.

## 3. Security audit and fixes
Review each existing control and fix only verified gaps:

1. Helmet and HTTP security headers.
2. CORS allowlist and credential behavior.
3. Request body size limits.
4. Zod validation on all external inputs.
5. Authentication and role middleware on protected routes.
6. Rate limits on login and refresh endpoints.
7. Cookie security settings.
8. Centralized error handling and safe error responses.
9. Pino redaction of credentials and sensitive headers.
10. Request ID propagation.
11. Production environment validation.
12. Prisma error handling and sensitive-data exposure.

Reuse existing middleware and utilities. Keep configuration centralized.

## 4. Health endpoints
- Inspect whether health endpoints already exist.
- Add only missing functionality:
  - `/health/live`: process liveness, independent of database.
  - `/health/ready`: database connectivity check.
- Return minimal response data.
- Return a non-success status for readiness failures.
- Avoid exposing database errors or infrastructure details.
- Add tests for healthy and unavailable database scenarios.

## 5. Environment and operational documentation
- Review environment-variable usage across the application.
- Update `.env.example` with every required variable and safe placeholder values.
- Ensure production configuration rejects missing or unsafe secrets.
- Keep test and development configuration compatible.
- Document setup, migrations, server startup, tests, and API documentation access.
- Never include real secrets in examples or logs.

## 6. Testing

### OpenAPI
- OpenAPI JSON endpoint returns a valid specification.
- Swagger UI route loads successfully.
- All implemented routes are documented.
- Security schemes and role requirements are represented.
- Documented request and response shapes match implementation.

### Security
- CORS rejects unapproved origins.
- Credentials are not enabled for wildcard origins.
- Body-size limits reject oversized requests.
- Invalid input is rejected consistently.
- Protected routes reject missing or invalid authentication.
- Role restrictions remain enforced.
- Rate limits behave as configured.
- Error responses do not expose stack traces or internal details.
- Logs redact authorization headers, cookies, passwords, and tokens.
- Invalid production configuration prevents startup.

### Health
- Liveness succeeds without a database connection.
- Readiness succeeds when the database is available.
- Readiness fails safely when the database is unavailable.
- Health responses reveal no sensitive information.

### Regression
- Run the complete existing test suite.
- Run lint and formatting checks.
- Verify existing API response contracts remain unchanged.

## 7. Implementation sequence
1. Inspect existing code and document current controls.
2. Implement or update OpenAPI specification.
3. Register documentation routes.
4. Audit and fix security gaps.
5. Add missing health endpoints.
6. Validate environment configuration and update `.env.example`.
7. Add unit and integration tests.
8. Run full test suite, lint, and formatting.
9. Review the final diff for duplicate functionality and unintended contract changes.

## Definition of done
- OpenAPI specification and Swagger UI work.
- All implemented endpoints are accurately documented.
- Security gaps identified during inspection are fixed and tested.
- Health endpoints work as specified.
- Environment documentation is complete and contains no real secrets.
- Existing features continue to pass their tests.
- No unrelated business logic or schema changes are introduced.
- Changes are ready for review and integration into `develop-backend`.
