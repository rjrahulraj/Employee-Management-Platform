
---
name: terraform-review
description: Review Terraform infrastructure code for correctness, security, architecture, maintainability, cost and specification compliance.
argument-hint: "[feature-ids | changed | all | path] [optional review-focus]"
disable-model-invocation: true
---

# Terraform Review

## Objective
Identify infrastructure defects, security risks, architectural deviations and unnecessary complexity without modifying code.

## Input
`$ARGUMENTS`

Supported scopes:
- `changed`: current Git changes (default).
- Single or multiple feature IDs.
- `all`: complete Terraform codebase.
- Explicit Terraform directory path.

Optional focus: `correctness`, `security`, `architecture`, `state`, `cost`, `maintainability`.

Review all applicable categories by default.

## Examples
/terraform-review :- Review current Git changes
/terraform-review 02-networking :- Review a single feature
/terraform-review 02-networking 03-security-groups :- Review multiple features
/terraform-review all :- Review complete infrastructure
/terraform-review all security :- Review complete infrastructure with security focus
/terraform-review terraform/modules/rds cost :- Cost-focused RDS review


## Workflow

### 1. Understand Scope
- Read assigned specifications, plans and applicable rules.
- Inspect relevant Terraform files, Git diffs and dependencies.
- Inspect existing validation and execution plan reports when available.
- Identify intended infrastructure behavior and acceptance criteria.

### 2. Review

**Correctness**
- Verify specification and plan compliance.
- Check resource configurations, references, dependencies and module interfaces.
- Identify missing requirements and unintended changes.

**Architecture**
- Verify DEV, STAGE and PROD isolation.
- Check networking, service communication and module responsibilities.
- Verify application integration contracts without inventing missing values.

**Security**
- Review IAM permissions, STS authentication and security groups.
- Check public exposure, encryption, secrets and sensitive outputs.
- Verify private ECS and RDS placement and production safeguards.

**State Management**
- Check backend configuration, state isolation, locking and encryption.
- Identify state exposure, unsafe lifecycle changes and replacement risks.

**Cost and Reliability**
- Identify unnecessary resources and avoidable recurring costs.
- Review resource sizing, availability and environment-specific requirements.
- Never recommend weakening essential security to reduce costs.

**Maintainability**
- Check readability, naming, variables, outputs and meaningful comments.
- Identify unnecessary abstractions, duplication and complex expressions.
- Prefer simple, beginner-friendly implementations.

### 3. Report
Classify findings:
- CRITICAL: Immediate security, data-loss or infrastructure safety risk.
- HIGH: Major defect, security weakness or requirement violation.
- MEDIUM: Reliability, maintainability or cost concern.
- LOW: Minor improvement.

For each finding, provide:
- Severity and category.
- File and line reference.
- Issue and supporting evidence.
- Impact and recommended fix.

Conclude with:
- Reviewed scope.
- Findings summary.
- Missing verification evidence and blockers.
- Verdict: APPROVED, CHANGES REQUIRED or BLOCKED.

## Constraints
- Review only; do not modify code or automatically fix findings.
- Do not run validation or generate Terraform plans.
- Do not execute AWS operations, apply, destroy or state modifications.
- Do not expose credentials or sensitive data.
- Do not invent defects, requirements or cost estimates.
- Distinguish confirmed findings from potential risks.
- Do not approve when critical verification evidence is missing.
- Do not commit, push or create PRs.

## Context Efficiency
- Review assigned features and affected dependencies only.
- Avoid unnecessary repository-wide scans.
- Consolidate duplicate findings.
- Prioritize actionable issues over stylistic preferences.
