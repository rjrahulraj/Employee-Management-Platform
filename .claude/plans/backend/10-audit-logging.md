# Plan 10 — Audit Logging

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 10 |
| Branch | `feature/10-audit-logging` |
| Spec | `.claude/specs/backend/10-audit-logging.md` |
| Dependencies | Features 01–09 |

## 2. Implementation Approach
Inspect the existing `AuditLog` model, Prisma schema, service architecture, request context, and existing feature services. Extend existing structures instead of creating duplicate audit infrastructure.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Services | `src/services/audit.service.js` |
| Routes | `src/routes/audit.routes.js` |
| Controllers | `src/controllers/audit.controller.js` |
| Validators | `src/validators/audit.validator.js` |
| Middleware | Request context integration if needed |
| App | Register audit routes |
| Existing services | Add audit calls to relevant mutation/authentication operations |
| Tests | Audit service and API integration tests |
| Database | Prisma schema/migration only if required |

## 4. Implementation Sequence
1. Inspect and confirm the existing AuditLog schema.
2. Define stable action and entity identifiers.
3. Implement centralized audit service.
4. Add metadata sanitization and sensitive-field exclusion.
5. Integrate audit events into authentication flows.
6. Integrate events into user-management operations.
7. Integrate events into department-management operations.
8. Integrate events into employee-management operations.
9. Implement paginated audit-log retrieval and filters.
10. Register routes with authentication and ADMIN authorization.
11. Add integration and failure-handling tests.

## 5. Testing Strategy
- Successful and failed authentication events.
- User, department, and employee mutation events.
- Correct actor and entity information.
- Unauthenticated events with nullable actor.
- Metadata sanitization and secret exclusion.
- Pagination and each supported filter.
- Date-range validation.
- ADMIN versus non-ADMIN access.
- Audit immutability through application APIs.
- Transaction rollback when mutation and audit insertion share a transaction.
- Critical audit persistence failure behavior.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse the existing AuditLog model.
- Centralize event creation in one service.
- Do not duplicate audit logic across controllers.
- Keep audit records append-only through application APIs.
- Never log credentials, tokens, hashes, cookies, or complete request bodies.
- Use database transactions for critical business mutations and their audit events where possible.
- Avoid unrelated schema changes and refactoring.
- Do not implement frontend audit-log functionality.

## 7. Definition of Done
- All specification acceptance criteria pass.
- Required actions generate audit events.
- Audit retrieval, pagination, and filtering work.
- Sensitive values are excluded.
- Authorization and failure-handling tests pass.
- Automated tests, linting, and formatting pass.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.