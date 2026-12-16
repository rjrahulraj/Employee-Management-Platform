# Plan 05: Department Management — Implementation Plan

**ID:** FE-05  
**Related spec:** `.claude/specs/frontend/05-department-management.md`  
**Target branch:** `develop-frontend`  
**Feature branch:** `feature/05-department-management`  
**Dependencies:** FE-01, FE-02, FE-03, Backend 06

## 1. Pre-Implementation Checks

- Read FE-01, FE-02, FE-03, and Backend 06.
- Confirm API contracts, role permissions, validation, and deletion restrictions.
- Inspect existing frontend code and reuse shared components/services.
- Resolve contract gaps before implementation; do not invent behavior.

## 2. Suggested Structure

Adapt to the existing project; avoid duplicate files.

```text
src/features/departments/
├── pages/
│   ├── DepartmentsPage.jsx
│   ├── DepartmentDetailsPage.jsx
│   ├── CreateDepartmentPage.jsx
│   └── EditDepartmentPage.jsx
├── components/
│   ├── DepartmentsTable.jsx
│   ├── DepartmentForm.jsx
│   └── DeleteDepartmentDialog.jsx
├── services/
│   └── departmentApi.js
└── utils/
    └── departmentValidation.js
```

## 3. Implementation Sequence

1. **API service:** Implement list, details, create, update, and delete using the central API client and Backend 06 contracts.
2. **Access control:** Configure navigation and routes according to backend-defined ADMIN/HR permissions.
3. **Department list:** Implement supported search, filters, pagination, and UI states.
4. **Department details:** Display permitted department information and handle unavailable records.
5. **Create form:** Implement fields, backend-aligned validation, submission, and error handling.
6. **Edit form:** Load existing data and support permitted updates.
7. **Delete workflow:** Add confirmation, pending state, API integration, and backend restriction handling.
8. **Integration:** Verify navigation, authorization, API behavior, and shared UI consistency.
9. **Documentation:** Update relevant frontend documentation if necessary.

## 4. Testing

Write tests before or alongside implementation.

**Unit/component tests**
- Form validation and rendering.
- Department list states.
- Delete confirmation behavior.
- API service requests and errors.

**Integration tests**
- ADMIN/HR access according to backend permissions.
- List, search, filters, and pagination where supported.
- Create, view, and update operations.
- Successful and failed deletion.
- Deletion blocked by employee-assignment restrictions.
- Handle 401, 403, 404, 409, 429, 5xx, and network failures.
- Prevent duplicate submissions and delete requests.
- Handle missing or deleted departments.

Mock API responses using Backend 06 contracts.

## 5. Verification

Run:
- Linting.
- Unit and integration tests.
- Production build.
- Manual role/access checks.
- Responsive and keyboard-accessibility checks.

Fix regressions before completion.

## 6. Definition of Done

- FE-05 requirements and acceptance criteria are met.
- API integration matches Backend 06 exactly.
- Role permissions and deletion restrictions are respected.
- Tests, linting, and production build pass.
- No unrelated features or backend changes are introduced.
- Changes are committed on `feature/05-department-management` and submitted through a PR to `develop-frontend`.