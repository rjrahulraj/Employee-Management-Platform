# Spec 08 — Employee Search, Filter and Pagination

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 08 |
| Area | Backend |
| Branch | `feature/08-employee-search-filter-pagination` |
| Plan | `.claude/plans/backend/08-employee-search-filter-pagination.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03, 04, 06, 07 |

## 2. Objective
Extend employee listing with efficient search, filtering, sorting, and pagination using Prisma and PostgreSQL.

## 3. User Stories
- As an HR user, I want to search employees by name, email, or employee code.
- As an HR user, I want to filter employees by department and status.
- As an HR user, I want to sort employee results.
- As an HR user, I want to navigate large employee lists using pagination.

## 4. Functional Requirements
- **FR1:** Search employees by first name, last name, full name, email, or employee code.
- **FR2:** Filter by department ID.
- **FR3:** Filter by employee active status.
- **FR4:** Filter by designation.
- **FR5:** Filter by date-of-joining range.
- **FR6:** Support configurable pagination.
- **FR7:** Support sorting by approved fields.
- **FR8:** Support combining multiple filters.
- **FR9:** Return pagination metadata.
- **FR10:** Validate and limit query parameters.
- **FR11:** Restrict access to authenticated `ADMIN` and `HR` users.

## 5. API Contract

Extend existing endpoint:

### GET `/api/v1/employees`

Query parameters:

| Parameter | Description | Default |
|---|---|---|
| `page` | Page number, minimum 1 | `1` |
| `limit` | Results per page, maximum 100 | `10` |
| `search` | Name, email, or employee code search | — |
| `departmentId` | Department filter | — |
| `isActive` | `true` or `false` | — |
| `designation` | Designation filter | — |
| `dateFrom` | Joining date lower bound | — |
| `dateTo` | Joining date upper bound | — |
| `sortBy` | Approved sorting field | `createdAt` |
| `sortOrder` | `asc` or `desc` | `desc` |

Supported `sortBy` fields:
- `firstName`
- `lastName`
- `employeeCode`
- `dateOfJoining`
- `createdAt`

Example:
`GET /api/v1/employees?search=john&departmentId=abc&isActive=true&page=1&limit=20&sortBy=createdAt&sortOrder=desc`

Success — `200`:

Use the existing standard response format:
```json
{
  "success": true,
  "message": "Employees retrieved successfully",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

## 6. Search and Filter Rules
- Search is case-insensitive.
- Search should match first name, last name, full name, email, or employee code.
- Partial matches are supported.
- Multiple filters use AND logic.
- Search across multiple fields uses OR logic.
- `dateFrom` and `dateTo` are inclusive calendar-date boundaries.
- Reject `dateFrom` later than `dateTo`.
- Invalid boolean, date, sort field, or sort order values return validation errors.
- Do not expose arbitrary Prisma fields through sorting or filtering.

## 7. Pagination and Performance
- Use database-level filtering, sorting, and pagination.
- Use Prisma `skip` and `take` or an equivalent supported approach.
- Return accurate total count and total pages.
- Add a deterministic secondary sort by `id` to prevent unstable ordering.
- Avoid loading all employee records into application memory.
- Select only approved response fields and required department summary data.
- Add indexes only when justified by actual query patterns and existing schema.

## 8. Authorization and Error Handling
- Require authentication.
- Allow `ADMIN` and `HR`.
- Return `403` for insufficient permissions.
- Return `400` for invalid query parameters.
- Use existing standard API response and error formats.

## 9. Edge Cases
- Empty search string.
- Search containing special characters.
- No matching results.
- Page beyond available results.
- Limit above maximum.
- Invalid department ID.
- Invalid date or reversed date range.
- Unsupported sorting field.
- Multiple simultaneous filters.
- Large result sets.

## 10. Acceptance Criteria
- **AC1:** Employees can be searched across supported fields.
- **AC2:** Department, status, designation, and joining-date filters work.
- **AC3:** Multiple filters can be combined correctly.
- **AC4:** Pagination returns correct records and metadata.
- **AC5:** Sorting supports only approved fields and directions.
- **AC6:** Results have deterministic ordering.
- **AC7:** Filtering, sorting, and pagination execute at database level.
- **AC8:** Invalid query parameters return validation errors.
- **AC9:** Only ADMIN and HR can access the endpoint.
- **AC10:** Existing employee listing behavior remains backward-compatible.
- **AC11:** Automated tests cover search, filters, sorting, pagination, and edge cases.

## 11. Out of Scope
- Advanced analytics and reporting.
- Full-text search infrastructure such as Elasticsearch.
- Saved searches.
- Exporting employee results.
- Frontend search and filter UI.