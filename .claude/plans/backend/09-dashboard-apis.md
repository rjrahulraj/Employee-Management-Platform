# Plan 09 — Dashboard APIs

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 09 |
| Branch | `feature/09-dashboard-apis` |
| Spec | `.claude/specs/backend/09-dashboard-apis.md` |
| Dependencies | Features 01–08 |

## 2. Implementation Approach
Inspect existing Employee, Department, and User models, their status fields, date fields, relationships, and Prisma capabilities. Reuse existing authentication, authorization, validation, and response conventions.

## 3. Files to Create / Modify

Adapt paths to existing project structure.

| Area | Expected files |
|---|---|
| Routes | `src/routes/dashboard.routes.js` |
| Controllers | `src/controllers/dashboard.controller.js` |
| Services | `src/services/dashboard.service.js` |
| Validators | `src/validators/dashboard.validator.js` |
| App | Register dashboard routes |
| Tests | Dashboard service and API integration tests |
| Database | Schema/migration only if justified |

## 4. Implementation Sequence
1. Inspect existing models, relationships, and status/date fields.
2. Implement query validation.
3. Implement overview counts.
4. Implement employee distribution by department.
5. Implement monthly/yearly joining trends.
6. Implement recent employee listing.
7. Register routes with authentication and ADMIN/HR authorization.
8. Optimize independent queries and avoid N+1 operations.
9. Add integration and edge-case tests.

## 5. Testing Strategy
- Accurate total, active, and inactive counts.
- Department distribution, including zero-employee departments.
- Monthly and yearly joining trends.
- Date-range boundaries and invalid ranges.
- Recent employee limit and ordering.
- Empty database and empty result cases.
- ADMIN/HR authorization and forbidden roles.
- Response field filtering.
- Regression tests for existing APIs.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse existing database models and relationships.
- Do not introduce duplicate dashboard data tables.
- Use database-level aggregation.
- Do not load entire datasets into application memory.
- Use `dateOfJoining` for joining trends.
- Keep date/time handling consistent with project conventions.
- Avoid unnecessary schema changes, caching, and refactoring.
- Do not implement frontend dashboard functionality.

## 7. Definition of Done
- All specification acceptance criteria pass.
- All dashboard endpoints return correct data.
- Authorization and validation tests pass.
- Automated tests, linting, and formatting pass.
- Queries are efficient and avoid N+1 behavior.
- No sensitive data is exposed.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.