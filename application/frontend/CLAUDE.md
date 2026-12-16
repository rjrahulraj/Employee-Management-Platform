# Frontend Development Guidelines

## 1. Project Context

This is the frontend of an enterprise Employee Management Platform (EMP), built to demonstrate full-stack development, DevOps, cloud infrastructure, security, and production deployment practices.

The frontend is an independent application that communicates with the Node.js/Express backend through documented REST APIs.

**Technology stack:**
- Vite + React + JavaScript (JSX)
- React Router
- Tailwind CSS or the project's approved styling solution
- Native Fetch API through a centralized API client
- Vitest + React Testing Library
- ESLint

Use JavaScript, not TypeScript, unless explicitly approved. Follow existing dependency versions and project conventions.

## 2. Architecture

Use a feature-oriented, maintainable structure.

```text
src/
├── app/                 # App setup, router, providers
├── assets/
├── components/          # Shared UI, layout, forms, feedback
├── features/
│   ├── auth/
│   ├── dashboard/
│   ├── employees/
│   ├── departments/
│   └── users/
├── hooks/
├── services/
│   ├── api/             # Central API client and configuration
│   └── auth/
├── utils/
├── constants/
├── styles/
├── main.jsx
└── index.css

tests/
```

- Keep feature-specific pages, components, hooks, services, and tests inside their feature.
- Put genuinely reusable components and utilities in shared directories.
- Avoid unnecessary abstractions, duplicated logic, oversized components, and premature global state.
- Reuse existing code before creating new files or dependencies.

## 3. Roles and Permissions

The application supports:

- **ADMIN:** User management, employee management, department management, dashboard, and permitted administrative operations.
- **HR:** Employee and department operations and dashboard access according to backend permissions. No admin-only user management.

Rules:
- Backend RBAC is the source of truth.
- Frontend route guards and navigation checks improve UX; they are not security boundaries.
- Never assume a permission or role restriction that differs from the approved backend contract.
- Handle unauthorized and forbidden responses correctly.

## 4. Features and Routes

Implement features according to their approved specifications.

| Feature | Specification |
|---|---|
| Frontend foundation | FE-01 |
| Authentication/authorization foundation | FE-02 |
| Login/logout | FE-03 |
| User management | FE-04 |
| Department management | FE-05 |
| Employee management | FE-06 |
| Employee search/filter/pagination | FE-07 |
| Dashboard | FE-08 |
| Testing and hardening | FE-09 |

Primary routes:

```text
/login
/app
/app/dashboard
/app/users
/app/users/new
/app/users/:id
/app/users/:id/edit
/app/departments
/app/departments/new
/app/departments/:id
/app/departments/:id/edit
/app/employees
/app/employees/new
/app/employees/:id
/app/employees/:id/edit
```

Keep route definitions centralized and protect authenticated routes appropriately.

## 5. Backend Integration

- API base URL must be environment-configurable, e.g. `VITE_API_BASE_URL`.
- Backend APIs use the `/api/v1` prefix.
- Use one centralized API client for request configuration, authentication integration, response handling, and errors.
- Keep feature-specific API operations in their respective services.
- Follow approved backend specifications and API documentation exactly.

**API contract rules:**
- Never invent endpoints, HTTP methods, payload fields, query parameters, response structures, status values, or error formats.
- Backend specifications are authoritative for API behavior and business rules.
- If a contract is missing or ambiguous, stop and report the gap instead of guessing.
- Keep frontend and backend validation consistent; backend validation remains authoritative.
- Handle at least 400, 401, 403, 404, 409, 429, 5xx, and network failures appropriately.
- Distinguish authentication failure (401) from permission failure (403).

## 6. Authentication and Security

- Follow FE-02, FE-03, and the approved backend authentication contract.
- Do not independently choose token storage, transport, refresh, expiration, or logout invalidation behavior.
- Never store passwords or expose credentials, tokens, or sensitive data in logs.
- Never put secrets in frontend code or Vite environment variables; exposed `VITE_` variables are public.
- Prevent unsafe HTML rendering and injection vulnerabilities.
- Respect approved HTTPS, CORS, and CSRF requirements.
- Do not bypass backend authorization or business rules.

## 7. UI and State Management

- Build responsive, accessible interfaces suitable for desktop, tablet, and mobile.
- Use semantic HTML, labels, keyboard navigation, visible focus, and accessible feedback.
- Maintain consistent loading, empty, success, validation, and error states.
- Prevent duplicate form submissions and repeated destructive actions.
- Keep authentication state, server data, form state, and local UI state appropriately separated.
- Start with React state and Context; introduce additional state libraries only when justified.
- Use server-side search, filtering, sorting, and pagination when supported by the backend. Never paginate a fully fetched employee dataset locally.
- Do not fabricate dashboard metrics or business data.

## 8. Testing and Quality

Use Vitest and React Testing Library.

- Write tests before or alongside implementation.
- Test components, hooks, utilities, validation, API services, and feature workflows.
- Cover authentication, role access, CRUD, employee queries, dashboard, and error scenarios.
- Include invalid inputs, duplicate submissions, unauthorized requests, missing resources, network failures, and session expiry.
- Mock API responses using approved backend contracts.
- Keep tests independent of a running backend unless explicitly required.

Before completing work, run:

1. Linting.
2. Unit and integration tests.
3. Production build.
4. Relevant responsive and accessibility checks.

Do not weaken tests or hide failures to obtain a passing result.

## 9. Development Workflow

Follow this workflow for every feature:

1. Read the relevant specification and plan under `.claude/specs/frontend/` and `.claude/plans/frontend/`.
2. Review related backend specifications and existing implementation.
3. Identify dependencies, API contracts, and unresolved decisions.
4. Implement tests before or alongside the feature.
5. Implement only the approved scope.
6. Run relevant tests, linting, and build.
7. Review changes for security, accessibility, consistency, and regressions.
8. Summarize implementation, changed files, verification results, and unresolved issues.

**Specification authority:** Approved specifications and plans define scope. If implementation reveals missing requirements or architectural conflicts, stop and report them. Do not silently change scope, architecture, or API contracts.

## 10. Git Workflow

Target integration branch: `develop-frontend`.

- Create feature branches from the appropriate frontend integration branch.
- Naming: `feature/NN-feature-name`.
- Submit feature PRs to `develop-frontend`.
- Do not commit directly to shared branches.
- Do not merge frontend changes into backend or infrastructure branches.
- Keep commits focused and avoid unrelated changes.
- Never merge, push to shared branches, or alter branch protections without explicit authorization.

## 11. Scope Boundaries

The frontend owns UI, client-side state, navigation, API integration, and frontend tests.

It does not own:
- Backend business logic, database schema, or API implementation.
- Authentication authority or authorization enforcement.
- Docker, Terraform, AWS, Jenkins, or infrastructure implementation.

Do not modify backend or infrastructure files while implementing frontend features unless explicitly requested.

## 12. Completion Requirements

A feature is complete only when:
- Approved requirements and acceptance criteria are met.
- API integration follows the backend contract.
- Relevant tests, linting, and production build pass.
- Security, accessibility, and error handling are addressed.
- No unrelated changes or exposed secrets remain.
- Implementation results and known limitations are reported.