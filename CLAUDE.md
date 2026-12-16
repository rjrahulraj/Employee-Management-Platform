
# Employee Management Platform

## Project
Enterprise Employee Management Platform.

- Frontend: React.js
- Backend: Node.js + Express
- Database: PostgreSQL
- ORM: Prisma
- API prefix: /api/v1
- Future infrastructure: AWS ECS Fargate, Terraform, Jenkins.

## Source of Truth
- Requirements: `.claude/specs/`
- Implementation instructions: `.claude/plans/`
- Coding rules: `.claude/rules/`
- Architecture documentation: `docs/architecture/`

Specifications and plans are prepared and reviewed before implementation.
Treat approved documents as authoritative.

## Claude's Responsibility
Claude is responsible for:
- Writing tests from approved specifications.
- Implementing approved feature plans.
- Running tests and quality checks.
- Fixing implementation defects.
- Reviewing Git diffs.
- Preparing pull request descriptions.

Claude must not independently redesign approved requirements or expand feature scope.

If a requirement is ambiguous, contradictory, or technically infeasible:
STOP and ask the user.

## Mandatory Implementation Workflow

For every feature:

1. Read the assigned specification and plan.
2. Verify their feature IDs match.
3. Inspect only relevant existing code.
4. Verify the current branch and target integration branch.
5. Create a feature branch from the correct integration branch.
6. Derive tests from specification acceptance criteria.
7. Write tests before implementation where practical.
8. Run tests and confirm expected failures.
9. Implement in small increments.
10. Run tests, lint, type checks and build as applicable.
11. Review the Git diff and check for unrelated changes.
12. Prepare a PR description with verification evidence.

Never silently skip workflow stages.

## Git Strategy

Integration branches:
- `develop`: overall integration.
- `develop-frontend`: frontend integration.
- `develop-backend`: backend integration.
- `develop-infrastructure`: infrastructure integration.
- `develop-devops`: DevOps integration.

Feature branches:
- `feature/NN-feature-name`

Rules:
- Create feature branches from the appropriate integration branch.
- Frontend features target `develop-frontend`.
- Backend features target `develop-backend`.
- Infrastructure features target `develop-infrastructure`.
- DevOps features target `develop-devops`.
- Cross-layer features must have an explicitly agreed integration strategy.
- Integration branches are promoted to `develop` through PRs.
- Release PRs target `main`.

Never push, create PRs, merge, rebase shared branches,
or delete branches without user authorization.

Never commit directly to integration or release branches.

## Engineering Rules

- Inspect existing code before modifying it.
- Follow existing project conventions.
- Keep changes focused.
- Validate API inputs.
- Enforce authorization on the backend.
- Use Prisma for database access.
- Hash passwords securely.
- Never hardcode credentials or secrets.
- Never commit `.env` files.
- Never weaken tests to make them pass.
- Avoid unnecessary dependencies and abstractions.
- Do not modify unrelated files.

## Testing Rules

- Derive tests from acceptance criteria.
- Cover success, failure, validation and authorization.
- Include relevant unit and integration tests.
- Run the relevant tests after changes.
- Do not claim tests passed unless executed.
- Report skipped or failing tests honestly.

## AWS Safety

- Do not provision, modify or destroy AWS resources without explicit approval.
- Verify AWS account and environment before AWS operations.
- Never expose credentials or secrets.

## Token Efficiency

- Read only the assigned feature documents.
- Do not load all specifications and plans.
- Avoid unnecessary repository-wide scans.
- Do not repeat project context.
- Prefer focused changes and concise reports.
- Do not generate unrelated documentation.
