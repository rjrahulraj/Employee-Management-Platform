/**
 * An audit record could not be persisted (Feature 10).
 *
 * Deliberately neither an AppError nor a Prisma error: the services' constraint
 * translations let it pass, and the central error handler answers it with a
 * generic 500 whatever the database reported.
 */
export class AuditWriteError extends Error {
  /**
   * @param {Error & { code?: string }} cause - the persistence error
   * @param {{ action: string, entityType: string, actorId: string|null,
   *   entityId: string|null, outcome: string }} event - the lost event. Only these
   *   fields are kept, all safe to log; metadata is deliberately left out.
   */
  constructor(cause, { action, entityType, actorId, entityId, outcome }) {
    super(cause.message, { cause });
    this.name = 'AuditWriteError';
    this.event = { action, entityType, actorId, entityId, outcome };
  }
}
