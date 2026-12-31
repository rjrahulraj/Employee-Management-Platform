
---
name: terraform-plan
description: Generate and analyze Terraform execution plans with environment verification, resource change analysis and safety checks.
argument-hint: "[dev | stage | prod] [optional plan-file]"
disable-model-invocation: true
---

# Terraform Planning

## Objective
Generate or review a Terraform execution plan for the selected environment and identify infrastructure changes, risks and blockers.

## Input
`$ARGUMENTS`

- Environment: `dev`, `stage` or `prod` (required).
- Optional existing plan file for review.

Never infer the target environment.

## Examples
/terraform-plan dev :- Generate DEV execution plan
/terraform-plan stage :- Generate STAGE execution plan
/terraform-plan prod :- Generate PROD execution plan
/terraform-plan dev ./dev.tfplan :- Review existing DEV execution plan

## Workflow

### 1. Preflight
- Read relevant Terraform rules, specifications and environment configuration.
- Verify the selected environment directory and current Git branch.
- Check Terraform version and provider requirements.
- Verify backend configuration, state isolation and expected AWS account.
- Check required variables and authentication prerequisites.
- Obtain explicit approval before accessing AWS or remote state.

### 2. Initialize
- Verify AWS identity and expected role assumption.
- Initialize the selected environment using its configured backend when required.
- Preserve provider versions and dependency lock files.
- Stop on account mismatch, authentication failure, backend mismatch or unexpected migration requests.

### 3. Generate Plan
- Run `terraform plan -input=false -detailed-exitcode` using the selected environment configuration.
- Use configured variable files and approved inputs.
- Save a plan file only when requested.
- Never bypass state locking or use targeted planning without approval.

Exit codes:
- `0`: No changes.
- `1`: Planning failed.
- `2`: Changes detected.

For an existing plan file, verify its environment association and inspect it using `terraform show`.

### 4. Analyze
Identify:
- Resources to create, update, replace or destroy.
- Unexpected changes and configuration drift.
- Security, networking and IAM implications.
- Availability and production risks.
- Potential cost increases.
- Missing inputs and unresolved dependencies.

Highlight destructive operations and critical resource replacements.

### 5. Report
Provide:
- Environment, AWS account and verified role.
- Commands executed and planning status.
- Resource change summary.
- Significant changes and associated risks.
- Assumptions, warnings and blockers.
- Recommendation: ready for approval, requires review or blocked.

## Constraints
- Plan only one explicitly selected environment per invocation.
- Never execute apply, destroy, import or state migration.
- Never modify Terraform source files or infrastructure.
- Never bypass state locking or production safeguards.
- Never expose credentials, secrets or sensitive plan/state contents.
- Never commit generated plan files.
- Do not fabricate cost estimates or successful planning results.
- Never treat a successful plan as authorization to apply.

## Context Efficiency
- Inspect only the selected environment and its dependencies.
- Summarize significant changes instead of reproducing complete plan output.
- Reuse existing backend and provider configurations.
