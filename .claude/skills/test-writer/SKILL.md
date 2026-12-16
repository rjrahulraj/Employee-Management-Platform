---
name: test-writer
description: Generate test cases and executable automated tests from approved specifications and plans. Use before or during feature implementation when tests need to be created.
---

# Test Writer

## Objective

Create complete, maintainable, and CI/CD-ready tests based on approved project specifications and plans.

## Inputs

Accept:
- Feature type: `frontend` or `backend`
- Feature ID or name

Example: `/test-writer backend 03-user-management`

## Workflow

1. Identify the feature and read its approved specification and implementation plan.
2. Read relevant project rules, existing code, test setup, and related tests.
3. Identify requirements, acceptance criteria, dependencies, edge cases, and expected behavior.
4. Create test cases covering:
   - Happy paths and expected behavior
   - Input validation and boundary cases
   - Error handling and failure scenarios
   - Authentication and authorization
   - Relevant integration and security scenarios
5. Generate executable automated tests using the project's existing test framework and conventions.
6. Run relevant checks to verify test syntax, setup, and execution.
7. Summarize generated files, coverage, execution results, and unresolved gaps.

## File Locations

**Human-readable test cases:**
- `docs/testing/test-cases/frontend/`
- `docs/testing/test-cases/backend/`

**Executable tests:**
- Frontend: `application/frontend/tests/` or appropriate colocated test directories.
- Backend: `application/backend/tests/`

Never store executable tests inside `.claude/`.

## Rules

- Treat approved specifications and plans as the source of truth.
- Map test cases to requirements and acceptance criteria.
- Follow existing test frameworks, naming conventions, fixtures, and utilities.
- Reuse existing test infrastructure; avoid unnecessary dependencies.
- Use isolated test data, mocks, and synthetic fixtures.
- Keep tests deterministic, independent, and repeatable.
- Tests must run without Claude Code, manual interaction, or developer-specific configuration.
- Ensure compatibility with project package scripts and future Jenkins CI/CD execution.
- Never modify application implementation code.
- Never invent requirements or expected behavior.
- If requirements are unclear or test execution needs unavailable dependencies, document the issue instead of guessing.
- Do not weaken existing tests or change expected behavior to make tests pass.

## Completion Criteria

- Test cases cover the approved requirements and acceptance criteria.
- Corresponding executable tests are created.
- Tests follow project conventions and are CI/CD-ready.
- Test syntax and execution are verified where possible.
- Missing coverage, blockers, and execution failures are reported.