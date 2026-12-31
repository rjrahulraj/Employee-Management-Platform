---
paths:
  - "terraform/**"
---

# Terraform Development Workflow

- Follow approved specifications and implementation plans.
- Inspect existing Terraform files and dependencies before making changes.
- Implement only the assigned scope.
- Modify files only within `terraform/`.
- Keep DEV, STAGE and PROD configurations isolated.
- Reuse modules instead of duplicating infrastructure definitions.
- Keep environment-specific configuration outside reusable modules.
- Implement incrementally and preserve existing working configurations.
- Do not silently change approved architecture or module interfaces.
- Keep application integration values configurable until confirmed by the relevant phase.
- Run `terraform fmt` and `terraform validate` on affected configurations.
- Run TFLint and Checkov where applicable.
- Review Terraform plans before infrastructure changes.
- Identify resource creation, modification, replacement and destruction.
- Never execute `terraform apply` or `terraform destroy` without explicit user approval.
- Never claim successful validation without executing the relevant commands.
- Document implementation decisions, assumptions and unresolved dependencies.
- Report changed files, validation results and outstanding issues concisely.