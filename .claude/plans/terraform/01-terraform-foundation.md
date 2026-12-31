
# 01 — Terraform Foundation Implementation Plan

## Specification
`.claude/specs/terraform/01-terraform-foundation.md`

## Prerequisites
- Inspect existing `terraform/` structure and files.
- Verify compatible Terraform and AWS provider versions.
- Use feature branch `feature/01-terraform-foundation` from `develop-infrastructure`.

## Target Structure

```text
terraform/
├── bootstrap/
│   └── .gitkeep
├── modules/
│   └── .gitkeep
├── environments/
│   ├── dev/
│   │   ├── versions.tf
│   │   ├── providers.tf
│   │   ├── variables.tf
│   │   └── terraform.tfvars.example
│   ├── stage/
│   │   └── (same files as dev)
│   └── prod/
│       └── (same files as dev)
├── .gitignore
├── .tflint.hcl
└── README.md
```

Terraform initialization generates environment-specific `.terraform.lock.hcl` files.

## Implementation Steps

### 1. Prepare Structure
- Preserve existing directories and unrelated files.
- Create DEV, STAGE and PROD environment directories.
- Remove `environments/.gitkeep` once the directory contains tracked files.
- Retain placeholders in empty directories.

### 2. Configure Versions
In each `versions.tf`:
- Declare compatible Terraform version constraints supporting S3 native locking.
- Declare AWS provider source and compatible version constraints.
- Use consistent requirements across environments.

### 3. Define Variables
In each `variables.tf`, define:
- `aws_region`: target AWS region.
- `aws_account_id`: expected target account.
- `deployment_role_arn`: role assumed for deployment.

Use explicit types, descriptions and appropriate validation.

Keep environment identity fixed within its root configuration.

### 4. Configure Providers
In each `providers.tf`:
- Configure the AWS region.
- Restrict access using `allowed_account_ids`.
- Configure STS `assume_role` using the deployment role ARN.
- Configure default project, environment and management tags.
- Add meaningful comments explaining account restrictions and role assumption.

### 5. Provide Example Configuration
- Create `terraform.tfvars.example` for each environment.
- Use clearly identifiable placeholder account IDs and role ARNs.
- Document replacing placeholders before AWS operations.
- Do not create actual environment variable files containing real account details.

### 6. Configure Git Exclusions
Ignore:
- `.terraform/` directories.
- State files and backups.
- Actual `.tfvars` and `.tfvars.json` files.
- Generated execution plans using a documented naming convention.
- Actual backend configuration files.
- Terraform crash logs and local override files.

Preserve `.terraform.lock.hcl` and example configuration files.

### 7. Configure Validation
- Create a shared `.tflint.hcl` with compatible, versioned AWS plugin configuration.
- Use standard Terraform linting rules.
- Document Checkov commands without introducing blanket exclusions.

### 8. Document Foundation
In `README.md`, describe:
- Directory responsibilities.
- Required tools and selected versions.
- Separate environment and account strategy.
- AWS authentication and initial role prerequisites.
- Naming and tagging conventions.
- Example configuration setup.
- Static validation commands.
- Remote state bootstrap as the next feature.

## Validation Strategy
- Run `terraform fmt -check -recursive -diff`.
- Initialize each environment with `terraform init -backend=false`.
- Run `terraform validate` for each environment.
- Run TFLint using the shared configuration.
- Run Checkov against the foundation.
- Verify Git exclusions and inspect final Git diff.
- Report unavailable tools and failed checks.

Do not run Terraform plan or apply.

## Completion Criteria
- All specification acceptance criteria are satisfied.
- Environment roots pass applicable static checks.
- Generated provider lock files are retained.
- No infrastructure resources are declared or provisioned.
- No unrelated files are modified.
- Implementation and validation reports are ready for independent review.
