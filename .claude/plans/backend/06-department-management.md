# Plan 06 — Department Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 06 |
| Branch | `feature/06-department-management` |
| Spec | `.claude/specs/backend/06-department-management.md` |
| Dependencies | Features 01, 02, 03, 04, 05 |

## 2. Implementation Approach
Inspect the existing Department and Employee models, authentication middleware, role authorization, response conventions, and validation patterns. Reuse existing architecture and avoid unnecessary schema changes.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Routes | `src/routes/department.routes.js` |
| Controllers | `src/controllers/department.controller.js` |
| Services | `src/services/department.service.js` |
| Validators | `src/validators/department.validator.js` |
| App | Register department routes |
| Tests | Department service, controller, and API integration tests |
| Database | Prisma schema/migration only if required |

## 4. Implementation Sequence
1. Inspect existing Department and Employee schema relationships.
2. Confirm name uniqueness strategy, including case-insensitive uniqueness.
3. Implement request validation.
4. Implement department creation.
5. Implement paginated listing, search, and status filtering.
6. Implement retrieval by ID.
7. Implement department updates.
8. Implement activation/deactivation with employee-assignment checks.
9. Register routes with authentication and role authorization.
10. Add integration and edge-case tests.

## 5. Testing Strategy
- Create departments with valid and invalid data.
- Duplicate names, including different casing and whitespace.
- List pagination, search, and status filtering.
- Retrieve existing and non-existent departments.
- Update department fields.
- Reject invalid fields and inputs.
- ADMIN versus HR authorization.
- Prevent deactivation with active employee assignments.
- Allow deactivation when no active employees are assigned.
- Prevent assignment to inactive departments in the relevant service boundary.
- Concurrent duplicate department creation.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse existing authentication and authorization middleware.
- Reuse the existing Department model wherever possible.
- Do not implement employee assignment workflows in this feature.
- Enforce uniqueness at the database level as well as in service validation.
- Make deactivation checks safe against concurrent employee assignment changes.
- Do not allow hard deletion.
- Avoid unrelated schema changes or refactoring.

## 7. Definition of Done
- All specification acceptance criteria pass.
- All department endpoints work as specified.
- Authorization and business-rule tests pass.
- Automated tests, linting, and formatting pass.
- Database constraints support department-name uniqueness.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.