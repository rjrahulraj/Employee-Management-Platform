
# Frontend API and State Management

- Use the centralized API client and feature-specific service functions.
- Follow approved backend API contracts; never assume endpoints or response formats.
- Keep API calls outside presentation components where practical.
- Handle loading, success, validation, network, and API errors consistently.
- Handle `401` and `403` responses appropriately.
- Use server-side search, filtering, sorting, and pagination where supported.
- Keep state local by default; use shared state only when necessary.
- Prevent duplicate requests and stale data where relevant.