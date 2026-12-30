---
name: feature-workflow
description: Orchestrates the complete feature development lifecycle: specification and plan analysis, test generation, implementation, test execution, debugging, and code review. Manually invoke only when the complete workflow is required.
disable-model-invocation: true
---

# Feature Workflow

## Objective

Automate the complete development lifecycle for one or multiple approved frontend or backend features by coordinating existing skills and specialized agents.

## Inputs

Accept:
- Subsystem: `frontend` or `backend`
- One or multiple feature IDs/names
- Mode: `supervised` or `autonomous`
- Optional custom instructions

Examples:
- `/feature-workflow backend 03-user-management`
- `/feature-workflow frontend 03-login`
- `/feature-workflow backend 04-departments 05-employees`
- `/feature-workflow backend 03-user-management autonomous`

Default mode: `supervised`.

## Workflow

### 1. Understand Requirements

- Read approved specifications and implementation plans for all requested features.
- Read applicable global, subsystem, and testing rules.
- Inspect existing implementation, dependencies, and project structure.
- Identify feature dependencies and determine implementation order.
- Verify requirements and API contracts are sufficiently clear.
- Stop and request clarification if documents conflict or essential requirements are missing.

### 2. Generate Tests

Invoke `/test-writer` using `test-engineer`.

- Generate test cases mapped to acceptance criteria.
- Create executable automated tests.
- Follow approved test locations and conventions.
- Review test completeness before implementation.

### 3. Implement Features

Invoke `/implement` using the appropriate developer agent:

- Backend: `backend-developer`
- Frontend: `frontend-developer`

- Implement features in dependency order.
- Follow approved specifications and plans.
- Keep changes within assigned scope.
- Preserve generated tests.

### 4. Execute Tests

Invoke `/test-runner`.

- Execute relevant unit and integration tests.
- Record actual results and failures.
- Identify failed tests and environmental blockers.

### 5. Debug and Retest

If implementation-related failures occur:

1. Invoke `/debug` using the appropriate developer agent.
2. Diagnose and fix the implementation defect.
3. Invoke `/test-runner` again.
4. Repeat until tests pass or the workflow becomes blocked.

Do not modify tests merely to obtain passing results.

Maximum debugging iterations: 3 per feature unless explicitly authorized otherwise.

### 6. Code Review

Invoke `/code-review` using the appropriate reviewer:fea

- Backend: `backend-reviewer`
- Frontend: `frontend-reviewer`

For multiple features, review all requested features and their interactions.

- Check specification compliance.
- Identify functional, security, architecture, and maintainability issues.
- Report findings with severity and evidence.
- If critical or high-severity implementation defects are found, use `/debug`, rerun tests, and review again.
- Do not automatically fix optional recommendations.

### 7. Final Report

Provide:

- Features processed.
- Specification and plan compliance.
- Test cases and executable tests generated.
- Implementation summary and modified files.
- Test results: passed, failed, skipped.
- Debugging iterations and fixes.
- Code review findings by severity.
- Remaining issues and blockers.
- Overall status: COMPLETED / PARTIAL / BLOCKED.

## Execution Modes

### Supervised

- Pause after requirement analysis.
- Request approval before test generation.
- Request approval before implementation.
- Request approval before debugging changes.
- Request approval before final review.
- Never continue until the required approval is received.

### Autonomous

- Execute all stages sequentially without routine approval pauses.
- Continue through test failures and implementation-related debugging.
- Stop when clarification, authorization, or unavailable dependencies are required.
- Never perform unauthorized external or destructive operations.

## Rules

- Execute only when explicitly invoked.
- Approved specifications and plans are authoritative.
- Reuse existing skills; do not duplicate their workflows.
- Delegate to the appropriate specialized agents.
- Preserve separation between implementation, testing, debugging, and review.
- Never invent requirements or change approved contracts.
- Never weaken, skip, or delete tests.
- Do not modify unrelated features.
- Preserve existing user changes.
- Do not commit, push, create PRs, merge, or deploy.
- Report actual results; never claim unverified success.
- If a stage fails or becomes blocked, report the reason and do not falsely mark subsequent stages complete.