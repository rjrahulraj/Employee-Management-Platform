# Plan 05 — User Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 05 |
| Branch | `feature/05-user-management` |
| Spec | `.claude/specs/backend/05-user-management.md` |
| Dependencies | Features 01, 02, 03, 04 |

## 2. Implementation Approach
Inspect the existing User model, authentication services, role middleware, password utility, response format, and validation conventions. Reuse existing components and avoid duplicate logic.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Routes | `src/routes/user.routes.js` |
| Controllers | `src/controllers/user.controller.js` |
| Services | `src/services/user.service.js` |
| Validators | `src/validators/user.validator.js` |
| App | Register user routes |
| Tests | User service, controller, and API integration tests |

## 4. Implementation Sequence
1. Inspect existing schema and authentication utilities.
2. Implement request validation schemas.
3. Implement user creation with password hashing.
4. Implement paginated listing and email search.
5. Implement retrieval by ID.
6. Implement permitted user updates.
7. Implement activation/deactivation.
8. Implement role changes and administrator safety checks.
9. Revoke active refresh sessions on deactivation or role change.
10. Add routes with authentication and `ADMIN` authorization.
11. Add integration and edge-case tests.

## 5. Testing Strategy

- Create user with valid and invalid data.
- Duplicate email during creation and update.
- Password hashing and sensitive-field exclusion.
- List pagination, search, and invalid query parameters.
- Retrieve existing and non-existent users.
- Update permitted fields and reject unsupported fields.
- Change roles and account status.
- Reject unauthorized access.
- Prevent self-deactivation.
- Prevent deactivation or demotion of the last active administrator.
- Verify refresh-session revocation on status and role changes.
- Verify database uniqueness constraints handle concurrent duplicate creation.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse Feature 03/04 authentication and authorization utilities.
- Reuse the existing password-hashing implementation.
- Do not expose password hashes or internal fields.
- Do not allow user deletion.
- Keep administrator safety checks transaction-safe.
- Revoke refresh sessions when required.
- Do not introduce duplicate schema fields or unrelated refactoring.

## 7. Definition of Done
- All specification acceptance criteria pass.
- All user-management endpoints work as specified.
- Authorization and business-rule tests pass.
- Automated tests, linting, and formatting pass.
- No sensitive data is exposed.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.