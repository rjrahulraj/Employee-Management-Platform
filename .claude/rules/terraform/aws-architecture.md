---
paths:
  - "terraform/**/*.tf"
  - "terraform/**/*.tfvars"
---

# AWS Infrastructure Architecture

- Follow the approved EMP AWS architecture and infrastructure specifications.
- Keep DEV, STAGE and PROD in separate AWS accounts with independent infrastructure.
- Use reusable modules for infrastructure responsibilities.
- Keep environment-specific configuration in environment root modules.
- Deploy public-facing ALBs in public subnets.
- Place ECS Fargate tasks and RDS in private subnets.
- Use an Internet Gateway for public subnet connectivity.
- Use NAT Gateway only where required; consider availability and cost trade-offs.
- Restrict inbound and outbound traffic to necessary communication paths.
- Allow ALB-to-ECS and backend ECS-to-RDS communication through controlled security-group rules.
- Keep frontend and backend ECS services independently configurable.
- Use ECR for container image repositories.
- Use Secrets Manager for application and database secrets.
- Use KMS for encryption requirements.
- Use CloudWatch for logs, metrics and alarms.
- Use CloudTrail for AWS activity auditing.
- Use SNS for notifications where required.
- Design for availability, security, maintainability and cost efficiency.
- Keep application ports, health-check paths, container settings and environment variables configurable until confirmed by application specifications.
- Avoid introducing infrastructure services or architectural changes outside approved scope.