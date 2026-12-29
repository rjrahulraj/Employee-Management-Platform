/**
 * Shared authentication/CSRF constants (Feature 03).
 */

// Custom header the frontend must send on every unsafe-method request so
// csrfProtection can distinguish XHR/fetch calls from simple cross-site forms.
export const CSRF_HEADER_NAME = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'XMLHttpRequest';

// HTTP methods that never require CSRF protection.
export const SAFE_METHODS = Object.freeze(['GET', 'HEAD', 'OPTIONS']);

// Identical message used for every authentication failure (AC13).
export const AUTHENTICATION_REQUIRED_MESSAGE = 'Authentication required';
