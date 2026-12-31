---
paths:
  - "terraform/**/*.tf"
  - "terraform/**/*.tfvars"
---

# Terraform State Management

- Use an S3 backend for remote state.
- Keep DEV, STAGE and PROD states independently isolated.
- Enable S3 bucket versioning and encryption.
- Restrict state access using least-privilege IAM policies.
- Use native S3 lockfile support (`use_lockfile`) when supported by the pinned Terraform version.
- Do not use deprecated DynamoDB-based locking for new configurations.
- Keep backend configuration separate from environment-specific infrastructure variables.
- Never store credentials or secrets in backend configuration files.
- Bootstrap state infrastructure separately from the environments that depend on it.
- Prevent accidental deletion of state buckets and critical state objects.
- Never commit state files, backups or sensitive state data to Git.
- Do not expose state contents in logs, outputs or documentation.
- Use consistent, environment-specific state keys.
- Document backend initialization, migration and recovery procedures.
- Never migrate, replace or delete existing state without explicit approval.
- Verify backend configuration and target environment before state operations.