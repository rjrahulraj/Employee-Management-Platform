# Spec 04: User Management — Specification

**ID:** FE-04  
**Area:** Frontend  
**Status:** Draft  
**Target branch:** `develop-frontend`  
**Feature branch:** `feature/04-user-management`  
**Dependencies:** FE-01, FE-02, FE-03, Backend 05 — User Management

## 1. Objective

Implement an ADMIN-only interface to create, view, update, search/list, and manage the status of platform users through the documented backend REST APIs.

## 2. Access and Routes

- Accessible only to authenticated ADMIN users.
- HR users must not see user-management navigation or access its routes.
- Backend RBAC remains authoritative; frontend guards are not security controls.
- Routes:
  - `/app/users` — user list
  - `/app/users/new` — create user
  - `/app/users/:id` — user details
  - `/app/users/:id/edit` — edit user
- Unauthorized access follows FE-02 behavior.

## 3. Functional Requirements

### User List
- Display users using backend-supported fields.
- Support server-side pagination/search/filtering only where defined by Backend 05.
- Provide loading, empty, error, and retry states.
- Provide navigation to user details and creation.

### Create User
- Provide a form using backend-supported fields.
- Validate required fields and formats consistently with backend rules.
- Show field-level validation errors where possible.
- Prevent duplicate submissions.
- Never expose or store passwords beyond the submission flow.

### User Details and Update
- Display available user information without exposing password hashes, tokens, or other sensitive fields.
- Allow editing only backend-supported fields.
- Populate forms using the selected user's current data.
- Handle missing, deleted, or inaccessible users.

### User Status
- Support status changes through the backend status endpoint.
- Require confirmation for status-changing actions.
- Reflect the updated status only after successful API response.
- Handle restrictions such as self-deactivation or last-admin protection if enforced by the backend.

## 4. API Integration

Use the FE-01 central API client and the approved Backend 05 contract.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/users` | Create user |
| GET | `/api/v1/users` | List users |
| GET | `/api/v1/users/:id` | Get user |
| PUT | `/api/v1/users/:id` | Update user |
| PATCH | `/api/v1/users/:id/status` | Change user status |

Do not invent request fields, response structures, query parameters, status values, or validation rules. Follow Backend 05 exactly.

## 5. UI and Error Handling

- Reuse shared layout, form, table, feedback, and confirmation components.
- Maintain responsive and accessible layouts.
- Handle loading, empty, success, validation, and API error states.
- Distinguish 401, 403, 404, 409, 429, 5xx, and network failures.
- Preserve entered form data when safe and appropriate after recoverable errors.
- Prevent repeated actions while requests are pending.

## 6. Security

- ADMIN-only presentation and route protection.
- Backend authorization is mandatory and authoritative.
- Never display or log password hashes, credentials, tokens, or sensitive data.
- Do not store user passwords in browser storage.
- Do not bypass backend validation or business rules.
- Use only the approved authentication/session handling from FE-02 and FE-03.

## 7. Acceptance Criteria

- ADMIN can list, view, create, update, and change user status as permitted by the backend.
- HR cannot access user-management pages or actions.
- Forms follow backend validation and API contracts.
- Search, filters, and pagination work only as supported by the backend.
- Loading, empty, success, and failure states are handled.
- Duplicate submissions and unauthorized actions are prevented.
- All functionality has appropriate component, integration, and API-mocked tests.

## 8. Out of Scope

- Backend/API implementation or changes.
- Authentication/session strategy changes.
- Employee and department management.
- User deletion unless explicitly added to the approved backend contract.
- Password reset, invitation workflows, and MFA unless separately specified.

## 9. Dependencies and Open Decisions

Before implementation, verify Backend 05 for:
- User fields and create/update payloads.
- Roles and permitted role changes.
- Status values and transition restrictions.
- List pagination, search, and filter parameters.
- Validation and error response formats.
- Self-deactivation and last-admin restrictions, if applicable.

Backend 05 is the source of truth for all user-management API behavior.