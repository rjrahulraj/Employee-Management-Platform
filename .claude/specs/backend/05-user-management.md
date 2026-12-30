# Spec 05 — User Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 05 |
| Area | Backend |
| Branch | `feature/05-user-management` |
| Plan | `.claude/plans/backend/05-user-management.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03, 04 |

## 2. Objective
Provide secure administrative APIs to manage application users, including creation, retrieval, updates, role assignment, and account activation/deactivation.

## 3. User Stories
- As an administrator, I want to create users and assign roles.
- As an administrator, I want to view and search users.
- As an administrator, I want to update user details and roles.
- As an administrator, I want to deactivate or reactivate accounts.

## 4. Functional Requirements
- **FR1:** Create users with validated email, password, and role.
- **FR2:** List users with pagination and optional search.
- **FR3:** Retrieve a user by ID.
- **FR4:** Update permitted user fields.
- **FR5:** Change a user's role.
- **FR6:** Activate or deactivate a user.
- **FR7:** Prevent duplicate email addresses.
- **FR8:** Hash passwords using the existing password-hashing utility.
- **FR9:** Restrict all user-management endpoints to `ADMIN`.
- **FR10:** Never expose password hashes or internal authentication data.
- **FR11:** Revoke the affected user's active refresh-token sessions when their account is deactivated or their role changes.

## 5. API Endpoints

Base path: `/api/v1/users`

All endpoints require authentication and `ADMIN` role.

### POST `/`
Create a user.

Request:
```json
{
  "email": "employee@example.com",
  "password": "StrongPassword123!",
  "role": "HR"
}
```

Success — `201`:
```json
{
  "success": true,
  "message": "User created successfully",
  "data": {
    "id": "...",
    "email": "employee@example.com",
    "role": "HR",
    "isActive": true
  }
}
```

### GET `/`
List users.

Query parameters:
- `page` — default `1`
- `limit` — default `10`, maximum `100`
- `search` — optional email search

Success — `200`:
```json
{
  "success": true,
  "message": "Users retrieved successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 0
  }
}
```

### GET `/:id`
Retrieve a user by ID.

Success — `200`: Return public user fields.

### PATCH `/:id`
Update permitted user fields.

Request example:
```json
{
  "email": "updated@example.com",
  "role": "ADMIN"
}
```

Only explicitly supported fields may be updated. Do not allow password hashes, IDs, or internal fields.

### PATCH `/:id/status`
Activate or deactivate a user.

Request:
```json
{
  "isActive": false
}
```

Success — `200`: Return updated public user data.

## 6. User Data Contract
Expose only approved fields:
- `id`
- `email`
- `role`
- `isActive`
- `createdAt`
- `updatedAt`

Never expose:
- `passwordHash`
- refresh-token records or hashes
- internal security metadata

Use the existing User model and role definitions from Feature 02. Do not duplicate schema fields.

## 7. Business Rules
- Email addresses must be normalized consistently before storage and lookup.
- Email must be unique.
- Passwords must meet the existing password validation policy.
- Passwords must be hashed using the existing utility.
- Only supported roles (`ADMIN`, `HR`) may be assigned.
- Prevent an administrator from deactivating their own account.
- Prevent deactivation or role changes that would leave the system without an active administrator.
- Deactivation and role changes revoke the affected user's active refresh-token sessions.
- User deletion is not supported; use deactivation instead.

### Approved clarifications
These take precedence over the examples in sections 5 and 6.

- **Name:** `name` is required on create (trimmed, 1–100 characters), may be updated through `PATCH /:id`, and is returned in all public user responses.
- **Password policy:** at least 12 characters and at most 72 UTF-8 bytes, with at least one uppercase letter, one lowercase letter, one digit and one symbol.
- **Blocked admin actions:** self-deactivation and any change that would leave no active administrator return `409 CONFLICT`.
- **Active state:** `isActive` maps to the existing `status` column (`ACTIVE`/`INACTIVE`). No migration.
- **Hashing:** add `hashPassword` to `src/utils/password.js`, using `BCRYPT_ROUNDS`.
- **Unsupported fields:** rejected with `400`, not silently dropped.
- **No-op changes:** repeating the current status or role returns `200` and changes nothing, including refresh sessions.
- **Self-demotion:** allowed when another active administrator remains.
- **Atomicity:** a status or role change and its session revocation happen in one transaction.

## 8. Validation and Error Handling
- Validate IDs, request bodies, query parameters, and pagination.
- Return `404` for users that do not exist.
- Return `409` for duplicate email addresses.
- Return `400` for invalid role or unsupported fields.
- Return `403` for insufficient permissions.
- Use existing standard API response and error formats.

## 9. Edge Cases
- Duplicate email during creation or update.
- Invalid or unsupported role.
- Non-existent user ID.
- Invalid pagination values.
- Attempt to deactivate own account.
- Attempt to remove the last active administrator.
- Deactivation of an already inactive user.
- Reactivation of an inactive user.
- Role change while refresh sessions exist.

## 10. Acceptance Criteria
- **AC1:** Only authenticated administrators can access user-management endpoints.
- **AC2:** Administrators can create users with valid data.
- **AC3:** Duplicate emails are rejected.
- **AC4:** Passwords are stored only as hashes.
- **AC5:** Users can be listed with pagination and email search.
- **AC6:** Users can be retrieved and updated by ID.
- **AC7:** User roles and account status can be changed.
- **AC8:** Public responses never expose sensitive fields.
- **AC9:** Self-deactivation and removal of the last active administrator are prevented.
- **AC10:** Deactivation and role changes revoke active refresh sessions.
- **AC11:** Automated tests cover authorization, validation, and business rules.

## 11. Out of Scope
- User deletion.
- Password reset or password change.
- Email verification and invitations.
- Employee profile management.
- Department assignment.
- Frontend user-management screens.