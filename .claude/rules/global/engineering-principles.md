# Engineering Principles
- Follow the existing project architecture and coding conventions.
- Write simple, readable, maintainable, and secure code.
- Keep changes focused; avoid unrelated modifications and overengineering.
- Reuse existing components, utilities, and dependencies where appropriate.
- Avoid unnecessary dependencies and abstractions.
- Handle errors explicitly; never silently ignore failures.
- Never hardcode secrets, credentials, or environment-specific values.
- Preserve existing functionality unless the approved specification requires changes.
- Do not claim tests or checks passed without actually running them.

## Code Comments and Documentation
- Write clear, meaningful comments wherever they improve understanding.
- Explain **why**, business rules, non-obvious logic, assumptions, and important decisions—not obvious code.
- Add JSDoc or equivalent documentation to public functions, complex methods, APIs, and reusable modules where useful.
- Document complex workflows, validations, permissions, and side effects.
- Keep comments accurate and update them whenever related code changes.
- Avoid redundant, misleading, outdated, or excessive comments.
- Prefer self-explanatory names and clean code over comments that merely restate the implementation.