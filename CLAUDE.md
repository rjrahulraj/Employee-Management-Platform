
# Employee Management Platform

## Project
Enterprise Employee Management Platform.

- Frontend: React.js
- Backend: Node.js + Express
- Database: PostgreSQL + Prisma
- API prefix: `/api/v1`
- Infrastructure: AWS, Terraform, Docker, ECS Fargate
- CI/CD: Jenkins (future phase)

## Source of Truth
- Requirements: `.claude/specs/`
- Implementation instructions: `.claude/plans/`
- Coding rules: `.claude/rules/`
- Architecture documentation: `docs/architecture/`

Specifications and plans must be prepared and reviewed before implementation. Treat approved documents as authoritative.

## Claude's Responsibility
Claude is responsible for:
- Writing tests from approved specifications.
- Implementing approved application and infrastructure plans.
- Running relevant tests and quality checks.
- Fixing implementation defects.
- Reviewing Git diffs.
- Preparing implementation and PR documentation.

Claude must not independently redesign approved requirements or expand feature scope.

If a requirement is ambiguous, contradictory, or technically infeasible, stop and ask the user.

## Mandatory Development Workflow
For every task:
1. Read the assigned specification and plan.
2. Verify feature IDs and dependencies.
3. Inspect relevant existing files and conventions.
4. Verify the current branch and target integration branch.
5. Create the feature branch from the correct integration branch.
6. Derive tests and validation criteria from acceptance criteria.
7. Implement incrementally.
8. Run relevant tests, checks and builds.
9. Review Git diff and check for unrelated changes.
10. Report implementation and verification results.

Never silently skip required workflow stages.

## Git Strategy
Integration branches:
- `develop`: overall integration.
- `develop-frontend`: frontend integration.
- `develop-backend`: backend integration.
- `develop-infrastructure`: infrastructure integration.
- `develop-devops`: DevOps integration.

Feature branches: `feature/NN-feature-name`

Rules:
- Feature branches must originate from the appropriate integration branch.
- Frontend targets `develop-frontend`.
- Backend targets `develop-backend`.
- Infrastructure targets `develop-infrastructure`.
- DevOps targets `develop-devops`.
- Cross-layer features require an agreed integration strategy.
- Integration branches are promoted to `develop` through PRs.
- Release PRs target `main`.

Never push, create PRs, merge, rebase shared branches, or delete branches without authorization. Never commit directly to integration or release branches.

## Engineering Rules
- Inspect existing code before modifying it.
- Follow existing project conventions and approved architecture.
- Keep changes focused and avoid unnecessary dependencies or abstractions.
- Validate API inputs and enforce backend authorization.
- Use Prisma for database access.
- Hash passwords securely.
- Never hardcode credentials or secrets.
- Never commit `.env` files or sensitive configuration.
- Never weaken tests or security controls.
- Do not modify unrelated files.

## Application Development Rules
- Follow the approved frontend and backend specifications and plans.
- Preserve existing application architecture and integration contracts.
- Derive application tests from acceptance criteria.
- Cover success, failure, validation and authorization scenarios.
- Run relevant tests, linting, type checks and builds.
- Do not claim tests passed unless executed.
- Report skipped or failing tests honestly.

## Terraform and Infrastructure Rules
- Terraform implementation must remain inside `terraform/`.
- Application and other project directories may be inspected for integration context but must not be modified during Terraform tasks.
- Follow approved Terraform specifications and plans.
- Prefer simple, readable and beginner-friendly Terraform code.
- Use small, reusable modules with clear responsibilities.
- Avoid unnecessary abstractions, nested modules and complex expressions.
- Use separate environment directories for DEV, STAGE and PROD; do not use Terraform workspaces for environment separation.
- Keep each environment's configuration, AWS account and Terraform state independent.
- Reuse shared modules across environments.
- Use configurable AWS STS role assumption and temporary credentials.
- Never hardcode credentials, secrets or environment-specific account details.
- Follow least-privilege IAM, private networking, encryption and secure state-management practices.
- Keep application integration values configurable until confirmed by application specifications.
- Include meaningful comments explaining non-obvious decisions and configurations.
- Consider infrastructure cost without compromising required security.

## Terraform Validation
Run applicable checks after implementation:
- `terraform fmt`
- `terraform validate`
- TFLint
- Checkov
- Terraform plan review

Review planned resource creation, modification, replacement and destruction. Do not claim validation succeeded unless the checks were executed.

## AWS Safety
- Never provision, modify or destroy AWS resources without explicit approval.
- Verify the AWS account, assumed role and target environment before AWS operations.
- Never expose credentials, secrets or sensitive Terraform state.
- Never execute `terraform apply`, `terraform destroy` or state migration without explicit approval.
- Review production changes and destructive operations carefully.
- Prefer least-privilege permissions and temporary credentials.

## Token and Context Efficiency
- Read only assigned specifications, plans and relevant rules.
- Avoid unnecessary repository-wide scans.
- Do not repeat established project context.
- Prefer focused changes and concise reports.
- Do not generate unrelated documentation.
