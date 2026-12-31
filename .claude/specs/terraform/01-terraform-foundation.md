
# 01 — Terraform Foundation

## Objective
Establish a simple, secure and maintainable Terraform foundation for Project EMP infrastructure.

## Dependencies
None.

## Scope
- Terraform directory structure.
- Terraform and AWS provider version constraints.
- Independent environment root configurations.
- AWS authentication conventions.
- Naming and tagging conventions.
- Git exclusions, validation tooling and documentation.

## Requirements

### Directory Structure
- Preserve existing `bootstrap/`, `modules/` and `environments/` directories.
- Create independent root configurations under `environments/dev/`, `environments/stage/` and `environments/prod/`.
- Do not use Terraform workspaces for environment separation.
- Create infrastructure modules incrementally in subsequent features.

### Terraform and Providers
- Select and document compatible Terraform and AWS provider versions.
- Use Terraform 1.10 or later to support native S3 state locking.
- Declare version requirements in each environment root.
- Commit provider dependency lock files.
- Keep provider configuration in root modules.

### AWS Authentication
- Use the AWS default credential chain and configurable STS role assumption.
- Require explicit AWS region, expected account ID and deployment role ARN.
- Restrict provider access to the expected AWS account.
- Use temporary credentials; never hardcode credentials.
- Document initial account access and role prerequisites.

### Environment Configuration
- Keep DEV, STAGE and PROD configurations independent.
- Define typed variables with descriptions and appropriate validations.
- Provide example variable files without real account details or secrets.
- Use consistent resource naming based on project, environment and resource purpose.

### Common Tags
Configure provider default tags:
- Project: EMP
- Environment: dev, stage or prod
- ManagedBy: Terraform

### Validation and Documentation
- Configure basic TFLint rules for Terraform and AWS.
- Support Checkov without suppressing security findings.
- Ignore Terraform state, local working directories, sensitive variable files, generated plans and actual backend configuration files.
- Preserve example configuration files and dependency lock files.
- Document directory responsibilities, prerequisites, authentication and validation commands.

## Constraints
- Modify implementation files only within `terraform/`.
- Keep configurations simple, explicit and beginner-friendly.
- Do not introduce unnecessary modules or abstractions.
- Do not provision AWS resources.
- Remote backend configuration belongs to Feature 02.
- Do not modify frontend, backend or CI/CD configurations.

## Acceptance Criteria
- AC1: Existing Terraform directories are preserved.
- AC2: DEV, STAGE and PROD root configurations exist independently.
- AC3: Compatible Terraform and AWS provider constraints are declared.
- AC4: AWS authentication and account restrictions are configurable.
- AC5: Common naming and tagging conventions are documented.
- AC6: Example configurations contain no credentials or real account details.
- AC7: Git exclusions protect sensitive Terraform artifacts.
- AC8: Validation tooling and usage instructions are documented.
- AC9: All environment roots pass applicable static validation.
- AC10: No AWS resources or unrelated project files are modified.
