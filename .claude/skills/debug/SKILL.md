---
name: debug
description: Investigate test failures, identify root causes, and fix implementation defects according to approved specifications. Use when tests fail or unexpected application behavior occurs.
---

# Debug

## Objective

Diagnose and resolve defects without changing approved requirements, expected behavior, or test integrity.

## Inputs

Accept:
- Feature type: `frontend` or `backend`
- Feature ID or name
- Optional failing test or error details

Example: `/debug backend 03-user-management`

## Workflow

1. Read the approved specification, implementation plan, relevant rules, and associated test cases.
2. Inspect failing test output, error logs, and relevant source code.
3. Reproduce the issue using the appropriate test or command.
4. Identify the root cause before making changes.
5. Determine whether the issue is in implementation, test code, configuration, or environment.
6. Fix implementation defects within the approved feature scope.
7. Run the failing test and relevant regression tests.
8. Review changes for unintended side effects.
9. Report the root cause, changes, and verification results.

## Rules

- Treat approved specifications, plans, and test cases as authoritative.
- Fix the root cause, not just the symptom.
- Prefer minimal, focused changes.
- Preserve existing architecture and coding conventions.
- Do not silently change requirements or expand scope.
- Never weaken, skip, delete, or rewrite tests merely to make them pass.
- Do not modify expected test behavior unless an approved requirement or test defect justifies it.
- Do not hide errors or suppress meaningful warnings.
- Do not modify unrelated files.
- If the issue is caused by unclear requirements, missing dependencies, or environment configuration, report it and request clarification where necessary.
- Never claim a fix is successful without running relevant verification.

## Completion Criteria

Report:
- Root cause.
- Files changed and fixes applied.
- Tests executed and results.
- Regression impact or remaining risks.
- Overall status: FIXED, UNRESOLVED, or BLOCKED.