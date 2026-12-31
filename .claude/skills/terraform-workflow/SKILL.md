
---
name: terraform-workflow
description: Coordinate end-to-end Terraform feature implementation, validation, authorized planning and independent review using specialized agents.
argument-hint: "[feature-id] [env=dev|stage|prod|all] [mode=full|offline] [max-retries=2]"
disable-model-invocation: true
---

# Terraform Feature Workflow

## Objective
Orchestrate approved Terraform feature development using existing skills and specialized agents without duplicating their responsibilities.

## Input
`$ARGUMENTS`

- Feature ID or explicit specification and plan paths.
- `env`: target environment; required for execution planning.
- `mode`: `offline` (default) or `full`.
- `max-retries`: maximum implementation correction cycles (default: 2).

Offline mode performs implementation, static validation and review.
Full mode additionally performs execution planning after explicit approval.

## Examples
/terraform-workflow 01-terraform-foundation  :- Default offline workflow
/terraform-workflow 02-networking mode=offline :- Implementation, static validation and review
/terraform-workflow 02-networking env=dev mode=full :- Complete workflow including authorized DEV planning
/terraform-workflow 02-networking env=all mode=full :- Complete workflow with separate environment plans
/terraform-workflow 02-networking max-retries=3 :- Allow three correction cycles

## Workflow

### 1. Preflight
- Read assigned specifications, plans and applicable rules.
- Verify feature IDs, dependencies and acceptance criteria.
- Inspect relevant existing configurations.
- Verify Git branch and target `develop-infrastructure`.
- Create the feature branch according to the approved Git strategy.
- Confirm workflow scope and selected options.
- Stop on missing requirements, conflicts or unsafe working-tree conditions.

### 2. Implementation
Delegate to `terraform-developer` using `terraform-implement`.

Provide feature scope, document paths, dependencies and relevant constraints.

Require an implementation report before proceeding.

### 3. Static Validation
Delegate to `terraform-validator` using `terraform-validate`.

Validate changed configurations and affected environment roots.

On failure:
- Return actionable findings to `terraform-developer`.
- Implement only necessary corrections.
- Repeat affected checks.
- Stop when retry limit is reached or a blocker requires user input.

### 4. Execution Planning
Run only in full mode.

- Obtain explicit approval before AWS or remote state access.
- Delegate to `terraform-validator` using `terraform-plan`.
- Verify account, role, backend and selected environment.
- For `env=all`, plan each environment independently with approval.
- Stop on unexpected replacements, destructive changes or environment mismatches.
- Never apply the generated plan.

If approval is declined, mark planning as skipped and continue with an explicitly limited review.

### 5. Independent Review
Delegate to `terraform-reviewer` using `terraform-review`.

Provide specifications, plans, changed files and verification reports.

On CHANGES REQUIRED:
- Delegate necessary corrections to `terraform-developer`.
- Repeat affected validation and planning stages.
- Obtain fresh AWS approval where required.
- Repeat independent review within the shared retry limit.

On BLOCKED, stop and report missing evidence or dependencies.

### 6. Final Verification
- Verify final Git diff and scope compliance.
- Confirm verification reports correspond to the final code.
- Check for unrelated changes and sensitive generated files.
- Prepare a PR description without creating the PR.

### 7. Final Report
Include:
- Feature ID, branch and selected environments.
- Workflow stage results.
- Created and modified files.
- Acceptance criteria coverage.
- Validation and execution plan summaries.
- Review findings and resolution status.
- Retry count, assumptions and blockers.
- PR readiness: READY, CONDITIONAL or BLOCKED.
- Recommended next action.

## Safety and Control
- Modify implementation files only within `terraform/`.
- Never expand approved feature scope.
- Never bypass failed checks or unresolved review findings.
- Never weaken security controls to pass validation.
- Never execute apply, destroy, import or state migration.
- Never commit, push, merge or create PRs without authorization.
- Never claim unexecuted checks passed.
- Stop on critical security risks or destructive infrastructure changes.
- Do not run agents concurrently when they depend on or modify the same files.

## Context Efficiency
- Pass only relevant document paths, scope and findings to each agent.
- Reuse existing skills, rules and verification reports.
- Avoid repeating full project context or command logs.
- Rerun only affected checks after corrections.
- Use a shared retry limit across validation and review correction cycles.
