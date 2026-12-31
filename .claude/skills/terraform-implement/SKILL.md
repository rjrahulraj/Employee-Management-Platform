
---
name: terraform-implement
description: Implement approved Terraform specifications and plans using simple, secure and reusable infrastructure code.
argument-hint: "[feature-id | spec-path plan-path]"
disable-model-invocation: true
---

# Terraform Implementation

## Objective
Implement the assigned Terraform feature according to approved specifications, plans and applicable project rules.

## Input
`$ARGUMENTS`

Accept a feature ID or explicit specification and plan paths.

## example 
`
- /terraform-implement 01-terraform-foundation
- /terraform-implement .claude/specs/terraform/01-terraform-foundation.md .claude/plans/terraform/01-terraform-foundation.md
`

## Workflow

### 1. Understand
- Read the assigned specification and implementation plan from `.claude/specs/terraform/` and `.claude/plans/terraform/`.
- Verify feature IDs, scope, dependencies and acceptance criteria.
- Inspect relevant existing Terraform files and module interfaces.
- Verify the current Git branch against the project Git strategy.
- Stop if requirements, dependencies or branch configuration are unclear.

### 2. Implement
- Follow the approved plan incrementally.
- Modify only files within `terraform/`.
- Reuse existing modules and conventions.
- Keep modules simple, readable and environment-independent.
- Maintain separate DEV, STAGE and PROD directories, accounts and states.
- Keep environment-specific configuration in environment root modules.
- Define necessary variables, outputs, descriptions and validations.
- Preserve existing module interfaces unless changes are explicitly approved.
- Add meaningful comments explaining non-obvious configurations and decisions.
- Keep unconfirmed application integration values configurable.
- Follow applicable security, state-management and cost requirements.

### 3. Report
Provide a concise implementation summary containing:
- Feature ID and implementation status.
- Created and modified files.
- Implemented requirements.
- Assumptions and design decisions.
- Blockers, deviations and unresolved dependencies.
- Recommended next validation step.

## Constraints
- Do not expand scope or redesign approved architecture.
- Do not modify application code or unrelated files.
- Do not introduce unnecessary modules, dependencies or abstractions.
- Do not hardcode credentials or secrets.
- Do not write tests, run validation, generate execution plans or perform code reviews.
- Do not execute AWS operations, apply, destroy or state modifications.
- Do not commit, push or create PRs.
- Never claim unexecuted checks passed.

## Context Efficiency
- Read only assigned documents and relevant dependencies.
- Avoid repository-wide scans and repeated context.
- Reuse existing implementations where appropriate.
- Keep changes and reports focused.
