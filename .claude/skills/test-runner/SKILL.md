---
name: test-runner
description: Execute and verify frontend or backend automated tests using documented test cases and project scripts. Use after test generation, implementation, or bug fixes.
---

# Test Runner

## Objective

Execute automated tests, verify expected behavior, identify failures, and report results reliably for local development and future Jenkins CI/CD.

## Inputs

Accept:
- Feature type: `frontend` or `backend`
- Feature ID or name
- Optional scope: unit, integration, or all

Example: `/test-runner backend 03-user-management`

## Workflow

1. Identify the feature and read its approved specification, plan, test cases, and relevant project rules.
2. Inspect existing executable tests and available package scripts.
3. Verify required dependencies, environment variables, and test database configuration.
4. Run the relevant tests using existing project scripts.
5. If tests fail:
   - Identify the failing test and error.
   - Determine whether the cause is implementation, test code, configuration, or environment.
   - Report the likely root cause.
   - Do not modify application code or tests; use `/debug` for fixes.
6. Run relevant regression tests when appropriate.
7. Summarize results, failures, and coverage gaps.

## Execution Rules

- Prefer documented package scripts over custom commands.
- Run only against isolated test environments and databases.
- Never run destructive operations against shared or production environments.
- Use synthetic test data.
- Do not skip, weaken, delete, or alter tests to obtain passing results.
- Do not change application code, test cases, or test configuration.
- Preserve existing user changes.
- Verify actual command exit codes and results; never assume success.
- Tests must remain independent of Claude Code and suitable for Jenkins execution.
- If setup or dependencies are missing, report the blocker instead of inventing workarounds.

## Completion Criteria

Report:
- Tests executed and their scope.
- Passed, failed, and skipped counts.
- Failed test names and relevant error details.
- Environment or configuration issues.
- Coverage results, if available.
- Overall status: PASS, FAIL, or BLOCKED.

Never report PASS if relevant tests failed or could not execute.