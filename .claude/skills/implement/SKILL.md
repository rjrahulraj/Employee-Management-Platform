---
name: implement
description: Implement approved frontend or backend features using their specifications and plans. Use when application feature development is required.
---

# Implement

## Objective

Implement the assigned feature according to its approved specification and implementation plan without expanding scope.

## Inputs

Accept:
- Feature type: `frontend` or `backend`
- Feature ID or name

Example: `/implement backend 03-user-management`

## Workflow

1. Identify the feature and read its approved specification and implementation plan.
2. Read relevant global, frontend, or backend rules.
3. Inspect the existing project structure, related code, and dependencies.
4. Understand feature requirements, acceptance criteria, API contracts, and dependencies.
5. Implement the feature following the approved architecture and planned file structure.
6. Integrate with existing components, services, APIs, and modules as required.
7. Handle specified validation, permissions, errors, and edge cases.
8. Review implementation for completeness and consistency with approved documents.
9. Summarize implemented functionality and modified files.

## Rules

- Implement only the assigned feature and approved scope.
- Treat approved specifications and plans as the source of truth.
- Follow existing architecture, conventions, and project rules.
- Do not invent requirements, API contracts, or business logic.
- Do not silently change approved requirements or expand scope.
- Reuse existing components, utilities, and dependencies where appropriate.
- Avoid unnecessary abstractions, dependencies, and unrelated refactoring.
- Preserve existing functionality.
- Do not modify specifications, plans, or test cases.
- Do not create or modify tests; test generation and execution belong to separate skills.
- Do not debug unrelated failures or perform code reviews.
- If requirements conflict, dependencies are missing, or implementation is blocked, stop and report the issue instead of guessing.

## Completion Criteria

Report:
- Implemented functionality.
- Files created or modified.
- Integration points addressed.
- Deviations or blockers, if any.
- Any implementation work remaining.