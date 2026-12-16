# Spec 10 — Audit Logging

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 10 |
| Area | Backend |
| Branch | `feature/10-audit-logging` |
| Plan | `.claude/plans/backend/10-audit-logging.md` |
| Status | Planned |
| Dependencies | Features 01–09 |

## 2. Objective
Implement centralized audit logging to record important application actions, including user management, department management, employee management, and authentication events.

## 3. User Stories
- As an administrator, I want to track important actions performed by users.
- As an administrator, I want to identify who changed a record and when.
- As an administrator, I want to review audit history for accountability and troubleshooting.

## 4. Functional Requirements
- **FR1:** Record important application actions in the database.
- **FR2:** Capture the actor's user ID when authenticated.
- **FR3:** Capture action, entity type, entity ID, timestamp, and outcome.
- **FR4:** Support optional metadata containing safe change details.
- **FR5:** Record relevant authentication events.
- **FR6:** Provide paginated audit-log retrieval.
- **FR7:** Support filtering by actor, action, entity type, entity ID, outcome, and date range.
- **FR8:** Restrict audit-log retrieval to `ADMIN`.
- **FR9:** Prevent modification or deletion through application APIs.
- **FR10:** Ensure audit failures are handled according to the action's security and consistency requirements.
- **FR11:** Never store passwords, tokens, hashes, or other sensitive values.

## 5. Audit Events

Record relevant events from existing features:

| Area | Events |
|---|---|
| Authentication | Login success/failure, logout, refresh-token reuse |
| User management | User created, updated, role changed, activated/deactivated |
| Department management | Department created, updated, activated/deactivated |
| Employee management | Employee created, updated, activated/deactivated, department reassigned |

Do not record routine read operations by default.

## 6. Audit Data Contract

Use the existing `AuditLog` model from Feature 02. Adapt implementation to its actual fields.

Required logical information:

| Field | Description |
|---|---|
| `id` | Unique audit event ID |
| `actorId` | User who performed the action; nullable for unauthenticated events |
| `action` | Event/action identifier |
| `entityType` | Affected resource type |
| `entityId` | Affected resource ID; nullable where unavailable |
| `metadata` | Optional safe structured details |
| `outcome` | `SUCCESS` or `FAILURE` |
| `ipAddress` | Optional request IP, subject to retention/privacy policy |
| `userAgent` | Optional client information |
| `createdAt` | Event timestamp |

Do not add duplicate fields if the existing schema already represents them.

## 7. Audit Service
Provide a centralized reusable audit service.

Responsibilities:
- Accept structured audit-event input.
- Normalize action and entity identifiers.
- Exclude sensitive fields from metadata.
- Record actor and request context when available.
- Persist events using Prisma.
- Avoid logging secrets or complete request/response bodies.

Use stable action identifiers, such as:
- `USER_CREATED`
- `USER_ROLE_UPDATED`
- `EMPLOYEE_UPDATED`
- `DEPARTMENT_DEACTIVATED`
- `LOGIN_SUCCESS`
- `LOGIN_FAILED`
- `LOGOUT`
- `REFRESH_TOKEN_REUSE`

## 8. API Endpoints

Base path: `/api/v1/audit-logs`

All endpoints require authentication and `ADMIN` role.

### GET `/`
List audit events.

Query parameters:
- `page` — default `1`
- `limit` — default `10`, maximum `100`
- `actorId` — optional
- `action` — optional
- `entityType` — optional
- `entityId` — optional
- `outcome` — optional
- `from` — optional start date
- `to` — optional end date

Success — `200`:
```json id="4z8q2p"
{
  "success": true,
  "message": "Audit logs retrieved successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 0
  }
}
```

Results must be ordered by `createdAt` descending with a stable secondary sort.

## 9. Business and Security Rules
- Audit records are append-only through application functionality.
- No public API may update or delete audit records.
- Audit metadata must use an allowlist of safe fields.
- Never store passwords, password hashes, access tokens, refresh tokens, cookie values, authorization headers, or secrets.
- Unauthenticated events may have a null actor ID.
- Failed login events must not reveal whether the email or password was incorrect.
- Audit event persistence must not silently fail for critical security events.
- For business mutations, write the audit event in the same database transaction as the mutation where possible.
- Avoid recording sensitive personal data unnecessarily.
- Access to audit logs is restricted to administrators.

## 10. Error Handling and Edge Cases
- Invalid filter values or dates.
- Invalid actor or entity IDs.
- Missing actor for unauthenticated events.
- Audit persistence failure.
- Entity mutation succeeds but audit insertion fails.
- Large audit-log datasets.
- Concurrent audit events.
- Attempts to access or modify logs without ADMIN authorization.

## 11. Acceptance Criteria
- **AC1:** Important actions generate structured audit records.
- **AC2:** Actor, action, entity, outcome, and timestamp are recorded correctly.
- **AC3:** Authentication events support unauthenticated actors.
- **AC4:** Audit metadata excludes sensitive information.
- **AC5:** Audit logs can be retrieved with pagination and filters.
- **AC6:** Only ADMIN can access audit-log APIs.
- **AC7:** Audit records cannot be modified or deleted through application APIs.
- **AC8:** Business mutations and their audit records are transactionally consistent where possible.
- **AC9:** Audit failures for critical security events are not silently ignored.
- **AC10:** Automated tests cover event creation, filtering, authorization, and sensitive-data exclusion.

## 12. Out of Scope
- Audit-log frontend UI.
- Audit export and reporting.
- External SIEM integration.
- Real-time audit streaming.
- Automatic archival infrastructure.
- Compliance certification.