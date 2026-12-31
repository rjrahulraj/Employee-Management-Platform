
---
name: terraform-validate
description: Validate Terraform configurations using formatting checks, Terraform validate, TFLint and Checkov.
argument-hint: "[changed | all | dev | stage | prod | path] [optional checks]"
disable-model-invocation: true
---

# Terraform Validation

## Objective
Validate the assigned Terraform scope and report configuration, syntax, linting and security issues.

## Input
`$ARGUMENTS`

Supported scopes:
- `changed`: affected configurations and dependent root modules (default).
- `all`: all Terraform configurations.
- `dev`, `stage`, `prod`: specific environment.
- Explicit Terraform directory path.

Optional checks: `fmt`, `validate`, `tflint`, `checkov`. Run all applicable checks by default.

## Examples 
/terraform-validate :- Validate changed configurations
/terraform-validate all :- Validate the entire Terraform directory
/terraform-validate dev :- Validate the DEV environment
/terraform-validate prod checkov :- Run PROD security checks only
/terraform-validate terraform/modules/networking :- Validate the networking module and affected roots
/terraform-validate changed fmt tflint :- Run selected checks on changed configurations

## Workflow

### 1. Determine Scope
- Identify relevant Terraform files, modules and root configurations.
- Include affected environment roots when shared modules change.
- Read applicable project rules and validation configurations.
- Check required tool availability.

### 2. Execute Checks

Formatting:
- Run `terraform fmt -check -recursive -diff` within the selected scope.

Configuration:
- Initialize affected root configurations using `terraform init -backend=false` when required.
- Run `terraform validate` for each affected root configuration.
- Preserve existing provider version constraints and lock files.

Linting:
- Run TFLint using existing project configuration.
- Initialize configured TFLint plugins when required.

Security:
- Run Checkov against relevant Terraform configurations.
- Respect approved exclusions and security policies.
- Report security findings without suppressing them.

Continue independent checks when one fails. Report blocked dependent checks separately.

### 3. Report
Provide a concise report containing:
- Validated scope and environments.
- Commands executed.
- Check status: PASS, FAIL, SKIPPED or BLOCKED.
- Findings with severity, file and line references where available.
- Recommended fixes.
- Overall validation status.

## Constraints
- Do not modify Terraform source files or automatically fix findings.
- Do not change provider versions, lock files or validation policies.
- Do not install missing system tools without approval.
- Do not access remote Terraform state or execute AWS operations.
- Do not run Terraform plan, apply or destroy.
- Do not suppress findings or weaken security checks.
- Do not commit or push changes.
- Never report unexecuted checks as passed.

## Context Efficiency
- Validate affected configurations by default.
- Avoid redundant checks and repository-wide scans.
- Summarize relevant failures instead of dumping complete logs.
- Reuse existing validation configurations.
