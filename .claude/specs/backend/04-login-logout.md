# Spec 04 — Login and Logout
mie
## 1. Metadata
| Field | Value |
|---|---|
| Feature ID | 04 |
| Area | Backend |
| Branch | `feature/04-login-logout` |
| Plan | `.claude/plans/backend/04-login-logout.md` |
| Status | Planned |
| Dependencies | Features 01, 02, 03 |

## 2. Objective
Implement the authentication lifecycle using JWT access tokens and rotating refresh tokens stored in HttpOnly cookies.

## 3. User Stories
- As a user, I want to log in using my credentials.
- As a user, I want my session to remain active through refresh-token rotation.
- As a user, I want to log out and invalidate my current session.
- As a user, I want to retrieve my authenticated account details.

## 4. Functional Requirements
- **FR1:** Authenticate users using email and password.
- **FR2:** Reject invalid credentials and inactive accounts.
- **FR3:** Return a short-lived access token after successful login.
- **FR4:** Set the refresh token in a secure HttpOnly cookie.
- **FR5:** Refresh access tokens using the refresh cookie.
- **FR6:** Rotate refresh tokens on every successful refresh.
- **FR7:** Detect refresh-token reuse and revoke the affected token family.
- **FR8:** Logout by revoking the current refresh-token family and clearing the cookie.
- **FR9:** Provide an authenticated endpoint to retrieve the current user.
- **FR10:** Validate request origin on cookie-authenticated state-changing endpoints.
- **FR11:** Apply rate limiting to login and refresh endpoints.

## 5. API Endpoints

Base path: `/api/v1/auth`

### POST `/login`
Authenticate using email and password.

Request:
```json
{
  "email": "user@example.com",
  "password": "password"
}
```

Success — `200`:
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "<jwt>",
    "user": {
      "id": "...",
      "email": "...",
      "role": "ADMIN"
    }
  }
}
```

Also sets the refresh-token HttpOnly cookie.

### POST `/refresh`
Requires a valid refresh-token cookie.

Success — `200`:
```json
{
  "success": true,
  "message": "Token refreshed",
  "data": {
    "accessToken": "<new-jwt>"
  }
}
```

Rotates the refresh cookie. The old refresh token must become unusable.

### POST `/logout`
Revokes the current refresh-token family and clears the refresh cookie.

Success — `200`:
```json
{
  "success": true,
  "message": "Logout successful",
  "data": null
}
```

Logout should be idempotent. Missing, invalid, or expired refresh cookies must not prevent cookie clearing.

### GET `/me`
Requires a valid access token.

Success — `200`:
```json
{
  "success": true,
  "message": "User retrieved successfully",
  "data": {
    "id": "...",
    "email": "...",
    "role": "ADMIN"
  }
}
```

Return only approved public user fields. Never expose password hashes or internal authentication data.

## 6. Authentication Flow

### Login
1. Validate request body.
2. Find user by normalized email.
3. Verify password using the existing password-hashing implementation.
4. Reject invalid credentials or inactive accounts.
5. Generate access token.
6. Generate opaque refresh token and persist its hash.
7. Set refresh cookie.
8. Return access token and public user data.

Use a generic invalid-credentials response to avoid revealing whether an account exists.

### Refresh
1. Validate request origin.
2. Read refresh token from cookie.
3. Hash token and locate its database record.
4. Reject missing, expired, revoked, or unknown tokens.
5. Atomically revoke/replace the old token and create its successor in the same family.
6. Issue a new access token.
7. Set the new refresh cookie.

If a previously rotated token is reused, revoke all active tokens in its family and reject the request.

Concurrent refresh attempts must not allow multiple valid successors. Use transaction-safe conditional updates or equivalent concurrency control.

### Logout
1. Validate request origin.
2. Read refresh token from cookie.
3. Revoke the associated token family when identifiable.
4. Clear the refresh cookie using matching cookie attributes.
5. Return success even if the cookie is absent or invalid.

### Current user
Use Feature 03 authentication middleware. Return the current user from the database with approved public fields.

## 7. Security Rules
- Use the existing password verification utility; never compare passwords directly.
- Use generic invalid-credentials errors.
- Never return or log refresh tokens.
- Never store raw refresh tokens.
- Enforce refresh-token expiry and revocation.
- Validate Origin against configured allowed origins for refresh and logout.
- Use the cookie configuration established in Feature 03.
- Apply rate limiting to login and refresh.
- Return 401 for invalid authentication.
- Logout revokes refresh sessions, but already-issued access tokens remain valid until expiry. Their short lifetime limits this window.
- Do not reveal whether a refresh token was unknown, expired, revoked, or reused through unnecessarily detailed public errors.

## 8. Validation and Error Handling
- Validate email and password inputs using existing validation conventions.
- Reject missing or malformed request bodies.
- Use standard API response and error formats from Feature 01.
- Suggested error codes:
  - `INVALID_CREDENTIALS`
  - `UNAUTHENTICATED`
  - `INVALID_REFRESH_TOKEN`
  - `REFRESH_TOKEN_REUSE`
  - `VALIDATION_ERROR`
  - `RATE_LIMIT_EXCEEDED`

## 9. Edge Cases
- Invalid email or password.
- Inactive or deleted account.
- Missing refresh cookie.
- Expired or revoked refresh token.
- Reuse of a rotated refresh token.
- Concurrent refresh requests.
- Logout called multiple times.
- Logout with an invalid or missing cookie.
- User becomes inactive between login and refresh.

## 10. Acceptance Criteria
- **AC1:** Valid credentials return an access token and set a refresh cookie.
- **AC2:** Invalid credentials return a generic authentication error.
- **AC3:** Inactive accounts cannot log in.
- **AC4:** Refresh returns a new access token and rotates the refresh cookie.
- **AC5:** Previous refresh tokens cannot be reused successfully.
- **AC6:** Reuse detection revokes the entire affected token family.
- **AC7:** Concurrent refresh attempts cannot create multiple valid successors.
- **AC8:** Logout revokes the current refresh-token family and clears the cookie.
- **AC9:** Logout remains successful when the cookie is absent or invalid.
- **AC10:** `/me` returns the authenticated user's approved public data.
- **AC11:** Rate limiting and origin validation are enforced.
- **AC12:** Automated tests cover all authentication flows and edge cases.

## 11. Out of Scope
- Registration and user creation.
- Password reset and password change.
- Email verification.
- OAuth and social login.
- Frontend authentication integration.
- Admin session-management endpoints.