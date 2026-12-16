# Spec 05 : Department Management — Specification

**ID:** FE-05  
**Area:** Frontend  
**Status:** Draft  
**Target branch:** `develop-frontend`  
**Feature branch:** `feature/05-department-management`  
**Dependencies:** FE-01, FE-02, FE-03, Backend 06 — Department Management

## 1. Objective

Implement an interface for authorized users to view, create, update, and delete departments through the approved backend APIs.

## 2. Access and Routes

- ADMIN and HR access according to Backend 06 permissions.
- Protect routes using FE-02 authorization patterns.
- Backend RBAC remains authoritative.
- Routes:
  - `/app/departments` — department list
  - `/app/departments/new` — create department
  - `/app/departments/:id` — department details
  - `/app/departments/:id/edit` — edit department

## 3. Functional Requirements

### Department List
- Display backend-supported department fields.
- Support search/filter/pagination only if provided by Backend 06.
- Include loading, empty, error, and retry states.
- Provide permitted create, view, edit, and delete actions.

### Create Department
- Form must follow backend-supported fields and validation rules.
- Show field-level validation errors where possible.
- Prevent duplicate submissions.
- Display success or API failure feedback.

### Department Details and Update
- Display department information returned by the backend.
- Allow updates only to permitted fields.
- Load existing data before editing.
- Handle missing, deleted, or inaccessible departments.

### Delete Department
- Require explicit confirmation.
- Call the approved delete endpoint.
- Reflect deletion only after successful response.
- Handle backend restrictions, especially departments containing employees.
- Never assume deletion is allowed merely because the UI exposes an action.

## 4. API Integration

Use the FE-01 central API client and exact Backend 06 contracts.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/departments` | Create department |
| GET | `/api/v1/departments` | List departments |
| GET | `/api/v1/departments/:id` | Get department |
| PUT | `/api/v1/departments/:id` | Update department |
| DELETE | `/api/v1/departments/:id` | Delete department |

Do not invent payload fields, response structures, query parameters, validation rules, or deletion behavior.

## 5. UI and Error Handling

- Reuse shared layout, forms, tables, feedback, and confirmation components.
- Maintain responsive and accessible layouts.
- Handle loading, empty, success, validation, and API error states.
- Distinguish 401, 403, 404, 409, 429, 5xx, and network failures.
- Prevent duplicate submissions and repeated delete actions.
- Preserve form input after recoverable errors where appropriate.

## 6. Security

- Enforce role-aware navigation and route protection.
- Backend authorization and validation are authoritative.
- Do not expose sensitive employee or user information.
- Use approved FE-02/FE-03 authentication handling.
- Do not bypass department deletion or update restrictions.

## 7. Acceptance Criteria

- Authorized users can list and view departments.
- Permitted users can create and update departments.
- Deletion follows backend permissions and business rules.
- Unauthorized users cannot access restricted operations.
- Forms and API calls match Backend 06.
- Loading, empty, success, and failure states work correctly.
- Duplicate actions are prevented.
- Component, integration, and error-path tests pass.

## 8. Out of Scope

- Backend/API implementation or changes.
- Employee management and employee assignment workflows.
- Department analytics/dashboard.
- Bulk operations unless separately specified.

## 9. Dependencies and Open Decisions

Verify Backend 06 for:
- Department fields and create/update payloads.
- ADMIN/HR permissions.
- Unique-name and validation rules.
- List query parameters and pagination.
- Delete restrictions and behavior when employees belong to a department.
- Error response formats.

Backend 06 is the source of truth for all department-management behavior.