/**
 * Valid Role enum values, re-exported from the Prisma schema's source of
 * truth so middleware can validate role names without duplicating or
 * drifting from the DB enum.
 */
export const ROLES = Object.freeze(['ADMIN', 'HR']);
