---
paths:
  - "terraform/**/*.tf"
  - "terraform/**/*.tfvars"
---

# Terraform Coding Standards

## Structure and Organization

- Follow the approved Terraform directory structure.
- Organize infrastructure by responsibility using reusable modules.
- Keep environment configurations separate from reusable modules.
- Keep bootstrap and global infrastructure responsibilities distinct.
- Avoid unnecessary abstractions, duplicated code and deeply nested modules.
- Keep environment-specific values outside reusable modules.

## Terraform Configuration

- Use consistent naming conventions: lowercase, descriptive names and underscores.
- Pin compatible Terraform and AWS provider versions.
- Use `required_version` and `required_providers`.
- Define inputs through `variables.tf` and expose necessary outputs through `outputs.tf`.
- Keep resource definitions in logically organized files.
- Use variable types, descriptions, defaults where appropriate, and validation rules.
- Use local values to simplify repeated expressions.
- Prefer explicit dependencies only when Terraform cannot infer them.
- Avoid unnecessary use of `depends_on`.
- Avoid hardcoded environment-specific values.

## Module Design

- Keep modules focused on a single infrastructure responsibility.
- Make modules reusable across DEV, STAGE and PROD.
- Expose only necessary inputs and outputs.
- Do not embed environment-specific assumptions in modules.
- Document module interfaces and important dependencies.
- Avoid creating modules for trivial configurations without a clear reuse benefit.
- Use official Terraform and AWS provider resources and data sources.

## Naming and Tagging

- Use consistent resource naming across environments.
- Apply common tags through reusable local values or module inputs.
- Support at least `Project`, `Environment` and `ManagedBy` tags where supported.
- Use predictable names for resources and Terraform state objects.

## Code Documentation

- Write meaningful comments explaining why configurations exist.
- Document non-obvious infrastructure decisions and trade-offs.
- Explain security implications and resource dependencies.
- Document important variables and outputs.
- Add file-level comments when they provide useful architectural context.
- Avoid comments that simply repeat resource names or Terraform syntax.

## Code Quality

- Run `terraform fmt` on modified Terraform files.
- Keep expressions readable and avoid unnecessarily complex logic.
- Avoid duplicated configurations.
- Do not introduce unnecessary dependencies or providers.
- Follow existing project conventions.
- Preserve backward compatibility of module interfaces unless changes are approved.
- Do not modify unrelated infrastructure.

## Outputs and Sensitive Data

- Expose only outputs required by other modules or environments.
- Mark sensitive outputs and variables appropriately.
- Never expose credentials, passwords or secret values in outputs.
- Avoid placing sensitive values directly in Terraform configuration or variable files.

## Change Management

- Follow approved specifications and implementation plans.
- Inspect existing resources and module dependencies before modifying them.
- Do not silently change existing resource names, addresses or module interfaces.
- Consider resource replacement and destruction implications before modifying resources.
- Explain potentially destructive changes before implementation.
- Update relevant documentation when module interfaces or infrastructure behavior change.

## Simplicity and Maintainability

- Prefer beginner-friendly, readable and straightforward Terraform implementations.
- Use simple, reusable modules with clearly defined responsibilities.
- Avoid unnecessary abstractions, nested modules and complicated expressions.
- Keep environment configurations explicit and easy to understand.
- Reuse modules across DEV, STAGE and PROD instead of duplicating infrastructure.
- Introduce complexity only when required by security, scalability, maintainability or project requirements.
- Explain non-obvious Terraform and AWS concepts through meaningful comments.
- Prioritize understanding and maintainability without compromising production-conscious security.