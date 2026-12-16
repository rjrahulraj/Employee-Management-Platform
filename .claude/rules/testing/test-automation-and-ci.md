# Test Automation and CI/CD

- All generated test cases and executable tests must be reusable in future CI/CD pipelines.
- Store executable tests in the appropriate frontend or backend project test directories, never inside `.claude/`.
- Keep test cases independent of Claude Code, manual steps, developer-specific paths, and interactive input.
- Use project package scripts to run tests with reliable exit codes.
- Ensure tests run consistently in local environments and Jenkins.
- Document required test setup, dependencies, and execution commands.