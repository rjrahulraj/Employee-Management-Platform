# Plan 04 — Login and Logout

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 04 |
| Branch | `feature/04-login-logout` |
| Spec | `.claude/specs/backend/04-login-logout.md` |
| Dependencies | Features 01, 02, 03 |

## 2. Implementation Approach
Inspect the existing authentication foundation, Prisma schema, password-hashing implementation, cookie helpers, middleware, and test conventions. Reuse Feature 03 utilities instead of duplicating them.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Routes | `src/routes/auth.routes.js` |
| Controllers | `src/controllers/auth.controller.js` |
| Services | `src/services/auth.service.js` |
| Validation | `src/validators/auth.validator.js` |
| Middleware | Rate-limiting middleware/configuration |
| App | Register auth routes |
| Tests | Auth service, controller, and API integration tests |
| Configuration | `.env.example` if new variables are required |

Follow existing project naming and layering conventions.

## 4. Implementation Sequence
1. Inspect existing authentication utilities and database models.
2. Implement login validation and service logic.
3. Implement login controller and route.
4. Implement refresh flow with atomic token rotation.
5. Implement refresh-token reuse detection and family revocation.
6. Implement logout and cookie clearing.
7. Implement authenticated `/me` endpoint.
8. Add login and refresh rate limiting.
9. Add origin validation to refresh and logout.
10. Add integration tests and update documentation if required.

## 5. Testing Strategy

### Login
- Valid credentials.
- Invalid email and password.
- Inactive/deleted user.
- Refresh cookie attributes.
- No sensitive user fields in response.

### Refresh
- Valid refresh token.
- Expired, revoked, unknown, or missing token.
- Successful token rotation.
- Reuse of previous token revokes family.
- Concurrent refresh attempts.
- Inactive user cannot refresh.

### Logout
- Valid logout revokes family.
- Missing/invalid cookie still clears cookie.
- Repeated logout is safe.
- Cookie clearing uses matching attributes.

### Current user
- Valid access token.
- Missing, invalid, or expired access token.
- Inactive or deleted user.
- Response excludes sensitive fields.

### Security
- Rate-limit behavior.
- Invalid Origin rejection.
- No token values in logs.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Reuse Feature 03 token, cookie, middleware, and refresh-token services.
- Do not duplicate authentication logic.
- Do not expose refresh tokens in response bodies.
- Keep rotation and reuse detection transaction-safe.
- Do not modify previously applied migrations unless a genuine schema change is required.
- Do not introduce frontend changes.
- Preserve standard response and error conventions.

## 7. Definition of Done
- All specification acceptance criteria pass.
- All four endpoints work as specified.
- Refresh rotation and reuse detection are tested.
- Automated tests, linting, and formatting pass.
- No secrets or tokens appear in logs.
- No unrelated changes or refactoring.
- Feature branch is ready to merge into `develop-backend`.