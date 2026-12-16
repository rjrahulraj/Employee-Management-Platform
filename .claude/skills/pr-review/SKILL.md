---
name: pr-review
description: Review an existing GitHub PR, report findings, request user approval, and merge it into its verified target integration branch. Use when a PR needs final review and merging.
---

# Prepare PR

## Objective

Review a PR thoroughly, report its status, obtain explicit user approval, and merge it only into its correct integration branch.

## Inputs

Accept:
- PR number or URL
- Optional review focus

Example: `/pr-review 42`

## Workflow

### 1. Identify PR

- Retrieve PR details, source branch, target branch, commits, and changed files.
- Identify the feature and relevant approved specifications and plans.
- Verify the target is the correct integration branch from which the feature work originated.
- Use the PR's verified base branch as the merge target.
- Never guess, substitute, or choose another target branch.
- If the target cannot be verified, stop and ask for clarification.

### 2. Review PR

Inspect:
- Compliance with approved specifications and plans.
- Functional correctness and missing requirements.
- Architecture and coding conventions.
- Frontend/backend integration and API contracts.
- Security, authorization, and validation.
- Database integrity and error handling.
- Test coverage and CI results.
- Unintended changes, regressions, and unnecessary modifications.

Run relevant non-destructive checks when appropriate.

### 3. Generate PR Report

Report:

**PR Information**
- PR number and title.
- Source branch.
- Verified target integration branch.
- Changed files and feature scope.

**Review Results**
- Overall status: APPROVED / CHANGES REQUIRED / BLOCKED.
- Critical, High, Medium, and Low findings.
- Findings with affected files, evidence, impact, and recommended fixes.
- Test and CI results.
- Specification compliance.
- Merge conflicts and other blockers.

### 4. Request Approval

- Present the complete review report.
- Clearly state the exact PR and target integration branch.
- Ask for explicit permission to merge.
- Do not merge, approve, or modify the PR before receiving authorization.
- If changes are required, do not merge; report the findings.

### 5. Merge After Approval

Only after explicit user approval:

1. Re-fetch PR and branch status.
2. Confirm the PR is still open and its source and target branches are unchanged.
3. Verify required checks pass and no blocking findings remain.
4. Confirm the merge target is the previously verified integration branch.
5. Merge the PR into that exact target branch only.
6. Verify the merge succeeded and report the resulting status.

## Rules

- Never merge into `main`, `develop`, or another integration branch unless it is the verified PR target and explicitly authorized.
- Never change the PR base branch to make merging possible.
- Never merge into a different branch as a fallback.
- Never bypass required reviews, CI checks, or branch protection.
- Never force-push, rebase shared branches, or modify PR commits.
- Never merge with unresolved critical or high-severity findings.
- Do not automatically fix review findings; use the appropriate implementation or debug workflow.
- If new commits arrive after review, review the changes again before merging.
- If conflicts, failed checks, or unexpected branch changes occur, stop and report them.
- Treat approval as authorization for this specific PR merge only.

## Completion Criteria

Report:
- Final review summary.
- Approval received.
- Verified source and target branches.
- Merge result.
- Merge commit or resulting commit SHA, when available.
- Any remaining issues.