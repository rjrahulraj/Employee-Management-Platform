---
name: code-review
description: Review one or multiple frontend, backend, or integrated features for correctness, security, maintainability, and compliance with approved specifications. Use before preparing a PR or when reviewing existing changes.
---

# Code Review

## Objective

Identify implementation defects, security risks, integration issues, and deviations from approved specifications without modifying code.

## Inputs

Accept:
- Feature type: `frontend`, `backend`, or `integration`
- One or multiple feature IDs/names
- Optional review scope: changed files, feature, or full integration

Examples:
- `/code-review backend 03-user-management`
- `/code-review frontend 02-login 03-dashboard`
- `/code-review integration 03-user-management 04-employee-management`

## Workflow

1. Identify all requested features and read their approved specifications and plans.
2. Read relevant project rules and understand feature dependencies.
3. Inspect the relevant source code, Git diff, and related integration points.
4. Review each feature against its requirements and acceptance criteria.
5. Check for:
   - Functional correctness and missing requirements
   - Architecture and coding convention violations
   - API contract and frontend/backend integration issues
   - Authentication, authorization, and security vulnerabilities
   - Validation and error-handling issues
   - Database integrity and performance concerns
   - Maintainability, duplication, and unnecessary complexity
6. Inspect shared components and dependencies for cross-feature regressions.
7. Run existing non-destructive checks only when useful and permitted.
8. Produce findings with evidence, severity, affected files, and recommended fixes.

## Review Rules

- Review against approved specifications and plans, not personal preferences.
- Review all requested features and their interactions.
- Prioritize actual defects over stylistic suggestions.
- Never modify source code, tests, specifications, or configuration.
- Do not assume behavior without inspecting the relevant implementation.
- Do not report speculative issues as confirmed defects.
- Avoid duplicate findings across multiple features.
- Do not perform deployments, merges, or other Git operations.
- If requirements are unclear, report the uncertainty.
- Clearly distinguish confirmed issues from recommendations.

## Finding Severity

- **CRITICAL:** Severe security vulnerability, data loss, or major system compromise.
- **HIGH:** Major functional defect, authorization bypass, or broken integration.
- **MEDIUM:** Incorrect behavior or significant reliability/maintainability issue.
- **LOW:** Minor issue with limited impact.
- **INFO:** Optional improvement or observation.

## Output Format

### Review Summary
- Features reviewed:
- Overall result: PASS / ISSUES FOUND / BLOCKED
- Critical / High / Medium / Low findings:

### Findings

For each finding:
- ID and severity
- Feature and affected file/line
- Problem and impact
- Evidence
- Recommended fix

### Cross-Feature Issues
Report shared-component, API-contract, dependency, and integration problems.

### Final Assessment
- Blocking issues
- Non-blocking recommendations
- Review scope limitations

A feature passes only when no unresolved critical or high-severity findings remain.