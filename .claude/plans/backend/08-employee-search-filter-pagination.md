# Plan 08 — Employee Search, Filter and Pagination

## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 08 |
| Branch | `feature/08-employee-search-filter-pagination` |
| Spec | `.claude/specs/backend/08-employee-search-filter-pagination.md` |
| Dependencies | Features 01, 02, 03, 04, 06, 07 |

## 2. Implementation Approach
Inspect the existing employee listing route, service, validator, Prisma schema, and response format. Extend Feature 07 implementation without duplicating endpoints or business logic.

## 3. Files to Create / Modify

Adapt paths to the existing project structure.

| Area | Expected files |
|---|---|
| Validators | `src/validators/employee.validator.js` |
| Services | `src/services/employee.service.js` |
| Controllers | `src/controllers/employee.controller.js` only if required |
| Database | Prisma schema/migration only if justified |
| Tests | Employee search, filter, sort, and pagination tests |

## 4. Implementation Sequence
1. Inspect existing employee listing implementation.
2. Extend query validation schemas.
3. Implement case-insensitive multi-field search.
4. Implement department, status, designation, and date filters.
5. Implement allowlisted sorting with deterministic secondary ordering.
6. Implement database-level pagination and total count.
7. Select only approved employee and department fields.
8. Add justified database indexes if necessary.
9. Add integration and edge-case tests.

## 5. Testing Strategy
- Search by first name, last name, full name, email, and employee code.
- Case-insensitive and partial search.
- Empty search and special characters.
- Each filter individually and in combination.
- Inclusive date boundaries and invalid date ranges.
- Pagination defaults, limits, empty results, and out-of-range pages.
- Valid and invalid sort fields and directions.
- Stable ordering for records with equal sort values.
- ADMIN/HR authorization.
- Regression tests for the original employee listing endpoint.

Use the isolated test database and existing test conventions.

## 6. Important Constraints
- Extend Feature 07 listing functionality; do not create a duplicate endpoint.
- Perform filtering, sorting, counting, and pagination in the database.
- Allowlist all sortable fields.
- Never pass raw user input directly into Prisma query structure.
- Preserve existing response and authorization conventions.
- Avoid unnecessary indexes and schema changes.
- Do not implement frontend functionality.

## 7. Definition of Done
- All specification acceptance criteria pass.
- Existing employee listing remains compatible.
- Search, filters, sorting, and pagination work together.
- Automated tests, linting, and formatting pass.
- Database queries avoid loading complete result sets into memory.
- No unrelated changes.
- Feature branch is ready to merge into `develop-backend`.