# Backend Authentication and Security

- Hash passwords using bcrypt; never store or return plaintext passwords.
- Follow the approved JWT authentication strategy.
- Enforce authentication, role-based authorization, and resource-level permissions on the backend.
- Never trust frontend permission checks.
- Protect sensitive routes and prevent unauthorized data access.
- Apply appropriate rate limiting, CORS, and secure HTTP headers.
- Never expose secrets, tokens, password hashes, or sensitive information.
- Use established security libraries; never implement custom cryptography.