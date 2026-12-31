/**
 * Stable identifiers of the audit trail (Feature 10). Stored values are part of
 * the retrieval contract, so existing ones must not be renamed.
 */

export const AUDIT_ACTIONS = Object.freeze({
  USER_CREATED: 'USER_CREATED',
  USER_UPDATED: 'USER_UPDATED',
  USER_ROLE_UPDATED: 'USER_ROLE_UPDATED',
  USER_ACTIVATED: 'USER_ACTIVATED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  DEPARTMENT_CREATED: 'DEPARTMENT_CREATED',
  DEPARTMENT_UPDATED: 'DEPARTMENT_UPDATED',
  DEPARTMENT_ACTIVATED: 'DEPARTMENT_ACTIVATED',
  DEPARTMENT_DEACTIVATED: 'DEPARTMENT_DEACTIVATED',
  EMPLOYEE_CREATED: 'EMPLOYEE_CREATED',
  EMPLOYEE_UPDATED: 'EMPLOYEE_UPDATED',
  EMPLOYEE_ACTIVATED: 'EMPLOYEE_ACTIVATED',
  EMPLOYEE_DEACTIVATED: 'EMPLOYEE_DEACTIVATED',
  EMPLOYEE_DEPARTMENT_REASSIGNED: 'EMPLOYEE_DEPARTMENT_REASSIGNED',
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  LOGIN_FAILED: 'LOGIN_FAILED',
  LOGOUT: 'LOGOUT',
  REFRESH_TOKEN_REUSE: 'REFRESH_TOKEN_REUSE',
});

export const AUDIT_ENTITY_TYPES = Object.freeze({
  USER: 'USER',
  DEPARTMENT: 'DEPARTMENT',
  EMPLOYEE: 'EMPLOYEE',
});

// Mirrors the AuditOutcome enum of the Prisma schema.
export const AUDIT_OUTCOMES = Object.freeze(['SUCCESS', 'FAILURE']);

// The only names metadata.changedFields may carry. Field names, never their values.
export const AUDIT_CHANGED_FIELDS = Object.freeze([
  'name',
  'email',
  'description',
  'firstName',
  'lastName',
  'phone',
  'designation',
  'dateOfJoining',
]);

// Metadata keys recorded as { from, to }.
export const AUDIT_TRANSITION_KEYS = Object.freeze(['role', 'departmentId']);
