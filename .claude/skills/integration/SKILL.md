---
name: integration
description: Integrate frontend and backend applications or selected features by connecting APIs, authentication, data flows, and application behavior. Supports single-feature, multiple-feature, and full-system integration.
---

# Integration

## Objective

Integrate frontend and backend applications according to approved specifications, plans, and API contracts while preserving their existing architecture.

## Inputs

Accept:
- Integration scope: `full`, `single-feature`, or `multiple-features`
- Feature IDs or names, when applicable
- Optional integration focus or custom requirements

Examples:
- `/integration full`
- `/integration single-feature 03-login`
- `/integration multiple-features 04-employee-management 05-department-management`
- `/integration full "focus on authentication and error handling"`

If scope is omitted, infer it from the supplied features. Ask for clarification only when necessary.

## Workflow

### 1. Understand Context

- Read relevant approved frontend/backend specifications and plans.
- Read project rules and existing integration documentation.
- Inspect frontend and backend project structures and current implementations.
- Identify dependencies, API contracts, authentication strategy, and configuration.
- Identify existing integration work to avoid duplication.

### 2. Assess Compatibility

Verify:
- API endpoints, HTTP methods, request and response formats.
- Authentication, token handling, and authorization.
- Field names, data types, validation, and error formats.
- Search, filtering, sorting, and pagination contracts.
- CORS, environment variables, API URLs, and connectivity.
- Frontend and backend feature dependencies.

Document incompatibilities before making changes.

### 3. Implement Integration

- Connect frontend API services to actual backend endpoints.
- Integrate authentication and protected routes.
- Connect frontend forms, components, and state to backend data.
- Integrate CRUD operations and relevant workflows.
- Handle loading, validation, success, and API error states.
- Ensure frontend behavior follows backend responses and permissions.
- Fix integration-specific implementation defects.
- Keep changes limited to the requested integration scope.

### 4. Verify Integration

- Inspect integration changes for contract compatibility and completeness.
- Identify relevant test cases and coordinate with `/test-runner` for execution.
- Use `/debug` for failures requiring separate defect investigation.
- Review affected workflows for unintended side effects.
- Report unverified functionality and remaining blockers accurately.

### 5. Report Results

Provide:
- Integration scope and features covered.
- Frontend/backend components connected.
- API contracts and workflows integrated.
- Files created or modified.
- Compatibility issues and resolutions.
- Verification results and outstanding issues.
- Overall status: COMPLETED / PARTIAL / BLOCKED.

## Rules

- Follow approved specifications, plans, and backend API contracts.
- Treat the backend as authoritative for API behavior and business rules.
- Never invent endpoints, request/response formats, or authentication behavior.
- Do not silently change approved backend contracts or frontend requirements.
- If a contract mismatch requires backend changes, identify it and request approval before changing the contract.
- Preserve existing frontend and backend architecture.
- Do not perform unrelated feature development or refactoring.
- Do not generate, modify, or weaken test cases; use `/test-writer` when new tests are needed.
- Do not independently debug unrelated defects; use `/debug` when appropriate.
- Do not modify infrastructure, deployment pipelines, or database schemas unless explicitly included in the approved integration scope.
- Do not merge branches or perform deployments without explicit authorization.

## Customization

Adapt the workflow to the requested scope:

- **Full:** Integrate all approved frontend and backend features and their dependencies.
- **Single-feature:** Integrate one feature and its required dependencies.
- **Multiple-features:** Integrate only the specified features and their dependencies.
- **Custom focus:** Prioritize the requested integration areas without ignoring essential compatibility requirements.

Do not expand the requested scope unnecessarily.

## Completion Criteria

- Requested frontend/backend connections are implemented.
- API contracts and authentication behavior are respected.
- Relevant workflows are connected.
- Integration changes are reviewed for consistency.
- Verification results and unresolved issues are reported.
- No unauthorized changes or operations are performed.