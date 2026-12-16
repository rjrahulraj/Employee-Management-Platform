# Plan 08: Dashboard — Implementation Plan

**ID:** FE-08  
**Related spec:** `.claude/specs/frontend/08-dashboard.md`  
**Target branch:** `develop-frontend`  
**Feature branch:** `feature/08-dashboard`  
**Dependencies:** FE-01, FE-02, FE-03, Backend 09

## 1. Pre-Implementation Checks

- Read FE-01, FE-02, FE-03, and Backend 09.
- Confirm metrics, definitions, response structures, and role permissions.
- Inspect existing shared layout, UI, and chart dependencies.
- Reuse existing dependencies where possible; avoid unnecessary chart libraries.
- Resolve API contract gaps before implementation.

## 2. Suggested Structure

Adapt to the existing project; avoid duplicate files.

```text
src/features/dashboard/
├── pages/
│   └── DashboardPage.jsx
├── components/
│   ├── SummaryCards.jsx
│   ├── MetricCard.jsx
│   └── DepartmentDistribution.jsx
└── services/
    └── dashboardApi.js
```

## 3. Implementation Sequence

1. **API service:** Implement summary and department-distribution requests using the central API client.
2. **Dashboard page:** Add the protected dashboard route and shared layout.
3. **Summary cards:** Render backend-provided metrics with clear labels and formatting.
4. **Distribution chart:** Visualize department data using an appropriate, accessible chart.
5. **Data handling:** Implement loading, empty, partial-data, error, and retry states.
6. **Authorization:** Verify ADMIN/HR visibility follows Backend 09.
7. **Integration:** Verify navigation, API behavior, responsive layout, and accessibility.
8. **Documentation:** Update relevant frontend documentation if necessary.

## 4. Testing

Write tests before or alongside implementation.

**Unit/component tests**
- Metric card rendering and formatting.
- Distribution chart data and empty state.
- Dashboard loading, error, and retry states.
- API service requests and error handling.

**Integration tests**
- Authorized ADMIN/HR dashboard access.
- Summary values match API responses.
- Distribution chart represents returned data correctly.
- Empty and partial responses are handled.
- 401, 403, 5xx, and network failures are handled.
- Retry reloads the relevant data.
- Responsive and accessible rendering.

Mock API responses using Backend 09 contracts.

## 5. Verification

Run:
- Linting.
- Unit and integration tests.
- Production build.
- Manual role/access checks.
- Responsive and accessibility checks.

## 6. Definition of Done

- FE-08 requirements and acceptance criteria are met.
- Metrics and visualizations use backend-provided data.
- API integration matches Backend 09 exactly.
- Role permissions and data visibility are respected.
- Tests, linting, and production build pass.
- No fabricated metrics or unrelated features are introduced.
- Changes are committed on `feature/08-dashboard` and submitted through a PR to `develop-frontend`.