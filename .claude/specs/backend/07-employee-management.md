# Spec 07 — Employee Management

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 07 |
| Area | Backend |
| Branch | `feature/07-employee-management` |
| Plan | `.claude/plans/backend/07-employee-management.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03, 04, 05, 06 |

## 2. Objective
Provide secure APIs to manage employee profiles, including creation, retrieval, updates, department assignment, and employment status changes.

## 3. User Stories
- As an HR user, I want to create employee records.
- As an HR user, I want to view employee information.
- As an HR user, I want to update employee details and department assignments.
- As an HR user, I want to manage employee employment status.
- As an administrator, I want to manage employee records.

## 4. Functional Requirements
- **FR1:** Create employees with validated profile information.
- **FR2:** List employees with pagination.
- **FR3:** Retrieve an employee by ID.
- **FR4:** Update permitted employee fields.
- **FR5:** Assign employees to departments.
- **FR6:** Support department reassignment.
- **FR7:** Activate or deactivate employee records.
- **FR8:** Prevent duplicate employee identifiers and email addresses.
- **FR9:** Allow only `ADMIN` and `HR` to manage employee records.
- **FR10:** Prevent assignment to inactive departments.
- **FR11:** Validate referenced departments before assignment.
- **FR12:** Return only approved employee fields.

## 5. API Endpoints

Base path: `/api/v1/employees`

All endpoints require authentication and `ADMIN` or `HR` role.

### POST `/`
Create an employee.

Request:
```json
{
  "employeeCode": "EMP001",
  "firstName": "John",
  "lastName": "Doe",
  "email": "john@example.com",
  "phone": "+911234567890",
  "departmentId": "department-id",
  "designation": "Software Engineer",
  "dateOfJoining": "2026-01-15"
}
```

Success — `201`: Return created employee details.

### GET `/`
List employees.

Query parameters:
- `page` — default `1`
- `limit` — default `10`, maximum `100`

Success — `200`: Return employee list and pagination metadata using the standard response format.

### GET `/:id`
Retrieve an employee by ID.

Success — `200`: Return employee details, including department information.

### PATCH `/:id`
Update employee details.

Request example:
```json
{
  "firstName": "Jonathan",
  "designation": "Senior Software Engineer",
  "departmentId": "new-department-id"
}
```

Only explicitly supported fields may be updated.

### PATCH `/:id/status`
Activate or deactivate an employee.

Request:
```json
{
  "isActive": false
}
```

Success — `200`: Return updated employee details.

## 6. Data Contract
Return approved fields:
- `id`
- `employeeCode`
- `firstName`
- `lastName`
- `email`
- `phone`
- `designation`
- `dateOfJoining`
- `isActive`
- `departmentId`
- `department` — approved department summary
- `createdAt`
- `updatedAt`

Use the existing Employee and Department models from Feature 02. Adapt field names to the actual schema and introduce migrations only when required.

## 7. Business Rules
- Employee codes must be unique.
- Employee email addresses must be unique and normalized consistently.
- Required fields must not be empty.
- Department assignment is required if the existing data model requires it; otherwise follow the existing schema's optionality.
- Assigned departments must exist and be active.
- Employees cannot be assigned to inactive departments.
- Department reassignment must validate the target department.
- Deactivation preserves the employee record and its historical data.
- Employee deletion is not supported; use deactivation.
- Employee records are separate from application User accounts. Do not automatically create login accounts.

## 8. Validation and Error Handling
- Validate IDs, request bodies, and query parameters.
- Return `404` for missing employees or departments.
- Return `409` for duplicate employee code or email.
- Return `400` for invalid input.
- Return `409` when assigning an employee to an inactive department.
- Return `403` for insufficient permissions.
- Use existing standard API response and error formats.

## 9. Edge Cases
- Duplicate employee code or email.
- Invalid or non-existent department ID.
- Assignment to inactive department.
- Department deactivated during employee assignment.
- Missing required fields.
- Invalid date of joining.
- Non-existent employee ID.
- Repeated activation/deactivation.
- Concurrent employee creation with duplicate identifiers.

## 10. Acceptance Criteria
- **AC1:** Only authenticated ADMIN and HR users can access employee-management endpoints.
- **AC2:** Employees can be created with valid data.
- **AC3:** Duplicate employee codes and emails are rejected.
- **AC4:** Employees can be listed with pagination.
- **AC5:** Employees can be retrieved by ID with department information.
- **AC6:** Supported employee fields can be updated.
- **AC7:** Department assignment and reassignment validate department existence and active status.
- **AC8:** Employee records can be activated and deactivated.
- **AC9:** Employee records are not hard-deleted.
- **AC10:** Responses exclude internal or sensitive fields.
- **AC11:** Automated tests cover authorization, validation, and business rules.

## 11. Out of Scope
- Advanced employee search, filtering, and pagination.
- Employee attendance and leave management.
- Payroll and salary management.
- Employee login-account creation.
- Employee document management.
- Frontend employee-management screens.