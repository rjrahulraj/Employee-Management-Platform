# Safety and Permissions

- Never expose, commit, or log secrets, credentials, tokens, or sensitive personal data.
- Never commit `.env` files or other secret-bearing files.
- Never run destructive database operations against development, staging, or production databases without explicit authorization.
- Use synthetic data for tests.
- Never deploy applications or modify AWS infrastructure without explicit authorization.
- Never weaken, delete, or skip tests simply to obtain passing results.
- Do not modify files outside the assigned scope without justification.
- Ask before performing irreversible or externally visible actions.
- Stop and report unexpected destructive changes or security risks.