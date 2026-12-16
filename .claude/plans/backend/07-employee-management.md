# Plan 07 — Employee Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 07 |
| Branch | `feature/07-employee-management` |
| Spec | `.claude/specs/backend/07-employee-management.md` |
| Dependencies | Features 01, 02, 03, 04, 05, 06 |

## 2. Implementation Approach
Inspect the existing Employee and Department models, authentication middleware, role authorization, validation conventions, and API response patterns. Reuse existing schema and services wherever possible.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Routes | `src/routes/employee.routes.js` |
| Controllers | `src/controllers/employee.controller.js` |
| Services | `src/services/employee.service.js` |
| Validators | `src/validators/employee.validator.js` |
| App | Register employee routes |
| Tests | Employee service, controller, and API integration tests |
| Database | Prisma schema/migration only if required |

## 4. Implementation Sequence
1. Inspect existing Employee and Department schema and relationships.
2. Confirm required fields, uniqueness constraints, and department optionality.
3. Implement request validation schemas.
4. Implement employee creation.
5. Implement paginated employee listing.
6. Implement retrieval by ID with department details.
7. Implement permitted employee updates.
8. Implement department assignment and reassignment validation.
9. Implement activation/deactivation.
10. Register routes with authentication and `ADMIN`/`HR` authorization.
11. Add integration and edge-case tests.

## 5. Testing Strategy
- Create employees with valid and invalid data.
- Duplicate employee code and email.
- Email normalization.
- List pagination and invalid query parameters.
- Retrieve existing and non-existent employees.
- Update permitted fields and reject unsupported fields.
- Assign to active, inactive, and non-existent departments.
- Reassign employees between departments.
- Activate and deactivate employee records.
- ADMIN/HR authorization and unauthorized access.
- Concurrent creation with duplicate identifiers.
- Concurrent department deactivation and employee assignment.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse existing Employee and Department models.
- Do not duplicate authentication or authorization logic.
- Do not automatically create application User accounts.
- Do not allow hard deletion.
- Enforce uniqueness at the database level.
- Ensure department assignment cannot race with department deactivation.
- Keep employee profile data separate from login credentials.
- Avoid unrelated schema changes or refactoring.

## 7. Definition of Done
- All specification acceptance criteria pass.
- All employee-management endpoints work as specified.
- Authorization and business-rule tests pass.
- Automated tests, linting, and formatting pass.
- Database constraints enforce employee identifier uniqueness.
- No sensitive or internal fields are exposed.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.