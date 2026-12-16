# Spec 09 — Dashboard APIs

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 09 |
| Area | Backend |
| Branch | `feature/09-dashboard-apis` |
| Plan | `.claude/plans/backend/09-dashboard-apis.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03, 04, 05, 06, 07, 08 |

## 2. Objective
Provide dashboard APIs that return summarized employee, department, and user statistics for the frontend.

## 3. User Stories
- As an administrator, I want to see an overview of employees and departments.
- As an HR user, I want to see employee statistics and department distribution.
- As a dashboard user, I want recent employee records and useful summary metrics.

## 4. Functional Requirements
- **FR1:** Return total employee count.
- **FR2:** Return active and inactive employee counts.
- **FR3:** Return total department count and active/inactive department counts.
- **FR4:** Return employee distribution by department.
- **FR5:** Return employee joining trends over time.
- **FR6:** Return recent employee records.
- **FR7:** Return user counts by role and account status.
- **FR8:** Restrict dashboard access to authenticated `ADMIN` and `HR` users.
- **FR9:** Use database aggregation instead of loading complete records.
- **FR10:** Support configurable date range for joining trends.
- **FR11:** Return consistent response structures, including empty-data cases.

## 5. API Endpoints

Base path: `/api/v1/dashboard`

### GET `/overview`
Return summary statistics.

Success — `200`:
```json id="x3a5k9"
{
  "success": true,
  "message": "Dashboard overview retrieved successfully",
  "data": {
    "employees": {
      "total": 0,
      "active": 0,
      "inactive": 0
    },
    "departments": {
      "total": 0,
      "active": 0,
      "inactive": 0
    },
    "users": {
      "total": 0,
      "active": 0,
      "inactive": 0
    }
  }
}
```

### GET `/department-distribution`
Return employee counts grouped by department.

Success — `200`:
```json id="x2s8p1"
{
  "success": true,
  "message": "Department distribution retrieved successfully",
  "data": [
    {
      "departmentId": "...",
      "departmentName": "Engineering",
      "employeeCount": 10
    }
  ]
}
```

Include departments with zero employees. Define whether inactive departments are included; default to active departments only.

### GET `/joining-trends`
Return employee joining counts grouped by calendar period.

Query parameters:
- `from` — optional start date.
- `to` — optional end date.
- `groupBy` — `month` or `year`, default `month`.

Success — `200`:
```json id="m7b9q2"
{
  "success": true,
  "message": "Joining trends retrieved successfully",
  "data": [
    {
      "period": "2026-01",
      "count": 5
    }
  ]
}
```

Use the date-of-joining field, not record creation time.

### GET `/recent-employees`
Return recently created employee records.

Query parameters:
- `limit` — default `5`, maximum `20`.

Return approved employee fields and department summary.

## 6. Authorization
- All dashboard endpoints require authentication.
- Allow `ADMIN` and `HR`.
- Use existing authentication and role middleware.
- Do not expose password hashes, refresh-token data, or internal user fields.

## 7. Business and Data Rules
- Counts must reflect current database state.
- Active/inactive counts must use the existing status fields.
- Employee distribution must use actual department relationships.
- Joining trends must use `dateOfJoining`.
- Recent employees are ordered by `createdAt` descending, with `id` as a stable secondary sort.
- Empty datasets return valid zero counts or empty arrays.
- Use consistent date and timezone handling.
- Dashboard queries must not modify application data.

## 8. Performance Requirements
- Use Prisma aggregate, groupBy, count, or parameterized raw SQL where necessary.
- Avoid loading all employees or users into memory.
- Select only required fields.
- Avoid N+1 queries.
- Use parallel queries where operations are independent.
- Add indexes only when justified by query patterns.

## 9. Validation and Error Handling
- Validate date ranges and `groupBy`.
- Reject invalid dates and `from` later than `to`.
- Enforce maximum recent-employee limit.
- Return standard API error responses.
- Return `403` for insufficient permissions.

## 10. Edge Cases
- No employees or departments.
- Departments with zero employees.
- Inactive departments.
- Missing date range.
- Invalid or reversed date range.
- Joining records with dates outside the requested range.
- Invalid grouping value.
- Large date ranges.
- Concurrent data changes during aggregation.

## 11. Acceptance Criteria
- **AC1:** Overview returns accurate employee, department, and user counts.
- **AC2:** Department distribution returns correct employee counts.
- **AC3:** Joining trends group by month or year correctly.
- **AC4:** Recent employees return the configured number of records.
- **AC5:** Empty datasets return valid responses.
- **AC6:** Only ADMIN and HR can access dashboard APIs.
- **AC7:** Aggregations execute in the database.
- **AC8:** Responses exclude sensitive and internal fields.
- **AC9:** Query parameters are validated.
- **AC10:** Automated tests cover calculations, authorization, and edge cases.

## 12. Out of Scope
- Dashboard frontend implementation.
- Charts or visualization components.
- Payroll and attendance analytics.
- Real-time dashboards and WebSockets.
- Caching infrastructure.
- Exporting dashboard reports.