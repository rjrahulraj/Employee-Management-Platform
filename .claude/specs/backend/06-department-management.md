# Spec 06 — Department Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 06 |
| Area | Backend |
| Branch | `feature/06-department-management` |
| Plan | `.claude/plans/backend/06-department-management.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03, 04, 05 |

## 2. Objective
Provide secure APIs to manage organizational departments, including creation, retrieval, updates, and activation/deactivation.

## 3. User Stories
- As an administrator, I want to create departments.
- As an authorized user, I want to view departments.
- As an administrator, I want to update department details.
- As an administrator, I want to deactivate or reactivate departments.

## 4. Functional Requirements
- **FR1:** Create a department with a unique name.
- **FR2:** List departments with pagination and optional search.
- **FR3:** Retrieve a department by ID.
- **FR4:** Update department details.
- **FR5:** Activate or deactivate a department.
- **FR6:** Prevent duplicate department names.
- **FR7:** Restrict department modifications to `ADMIN`.
- **FR8:** Allow authenticated `ADMIN` and `HR` users to view departments.
- **FR9:** Prevent deactivation when active employees are assigned to the department.
- **FR10:** Return department information without exposing internal database fields.

## 5. API Endpoints

Base path: `/api/v1/departments`

### POST `/`
<badge color="warning">ADMIN only</badge>

Create a department.

Request:
```json
{
  "name": "Engineering",
  "description": "Software development department"
}
```

Success — `201`: Return created department.

### GET `/`
<badge color="success">ADMIN, HR</badge>

List departments.

Query parameters:
- `page` — default `1`
- `limit` — default `10`, maximum `100`
- `search` — optional name search
- `isActive` — optional status filter

Success — `200`: Return department list and pagination metadata using the standard response format.

### GET `/:id`
<badge color="success">ADMIN, HR</badge>

Retrieve a department by ID.

Success — `200`: Return department details.

### PATCH `/:id`
<badge color="warning">ADMIN only</badge>

Update department details.

Request example:
```json
{
  "name": "Platform Engineering",
  "description": "Platform and infrastructure team"
}
```

Only supported fields may be updated.

### PATCH `/:id/status`
<badge color="warning">ADMIN only</badge>

Activate or deactivate a department.

Request:
```json
{
  "isActive": false
}
```

Success — `200`: Return updated department.

## 6. Data Contract
Return approved department fields:
- `id`
- `name`
- `description`
- `isActive`
- `createdAt`
- `updatedAt`

Use the existing `Department` model from Feature 02. Add fields only if the existing schema does not already support the requirements.

## 7. Business Rules
- Department names must be trimmed and normalized consistently.
- Department names must be unique, case-insensitively.
- Empty names are not allowed.
- Description is optional.
- Deactivated departments cannot receive new employee assignments.
- A department with active employees cannot be deactivated.
- Department deletion is not supported; use deactivation.
- Reactivation is allowed if the department was previously deactivated.

## 8. Validation and Error Handling
- Validate IDs, request bodies, and query parameters.
- Return `404` when a department does not exist.
- Return `409` for duplicate names.
- Return `409` when deactivation is blocked by active employee assignments.
- Return `400` for invalid input.
- Return `403` for insufficient permissions.
- Use existing standard response and error formats.

## 9. Edge Cases
- Duplicate names with different letter casing.
- Names with leading/trailing whitespace.
- Empty or excessively long names.
- Non-existent department ID.
- Invalid pagination or status filter.
- Deactivation with active employee assignments.
- Reactivation of an inactive department.
- Concurrent creation of departments with the same name.

## 10. Acceptance Criteria
- **AC1:** Only authenticated users can access department APIs.
- **AC2:** ADMIN can create, update, and change department status.
- **AC3:** ADMIN and HR can list and retrieve departments.
- **AC4:** Duplicate names are rejected case-insensitively.
- **AC5:** Department listing supports pagination, search, and status filtering.
- **AC6:** Department retrieval and updates work by ID.
- **AC7:** Departments with active employees cannot be deactivated.
- **AC8:** Deactivated departments cannot receive new employee assignments.
- **AC9:** Responses contain only approved fields.
- **AC10:** Automated tests cover authorization, validation, and business rules.

## 11. Out of Scope
- Employee assignment and transfer workflows.
- Department hierarchy or parent departments.
- Department deletion.
- Department-specific permissions.
- Frontend department-management screens.