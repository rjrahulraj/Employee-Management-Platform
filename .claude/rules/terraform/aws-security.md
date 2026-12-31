---
paths:
  - "terraform/**/*.tf"
  - "terraform/**/*.tfvars"
---

# AWS and Terraform Security

- Follow least-privilege IAM principles.
- Never hardcode credentials, secrets, account IDs or sensitive environment-specific values.
- Use configurable cross-account role assumption through AWS STS.
- Prefer temporary credentials over long-lived access keys.
- Restrict network access using explicit security-group rules.
- Keep ECS tasks and RDS in private subnets unless explicitly justified.
- Never expose RDS publicly.
- Allow database access only from authorized application security groups.
- Enable encryption at rest and in transit wherever supported.
- Use KMS and Secrets Manager for sensitive data and encryption requirements.
- Secure Terraform state with encryption, versioning and restricted IAM access.
- Never expose sensitive state contents or secrets through outputs.
- Avoid wildcard IAM permissions unless explicitly justified and documented.
- Apply deletion protection and lifecycle safeguards to critical production resources.
- Review security implications before introducing public access or destructive configurations.
- Never weaken security controls merely to simplify deployment or reduce cost.