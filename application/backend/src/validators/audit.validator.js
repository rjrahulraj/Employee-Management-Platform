import { z } from 'zod';
import { calendarDate, wholeNumber } from './employee.validator.js';
import { AUDIT_OUTCOMES } from '../constants/audit.js';

/**
 * Query schema for audit-log retrieval (Feature 10). Unknown parameters are
 * stripped.
 */

// Far beyond any real page, and small enough that the row offset stays an exact integer.
const MAX_PAGE = 2 ** 31 - 1;
const MAX_LIMIT = 100;

const uuid = z.string().uuid().toLowerCase();

// Action and entity type. Stored in upper case; an unknown value simply matches nothing.
// PostgreSQL text cannot store a NUL character or a lone surrogate.
const identifier = z
  .string()
  .trim()
  .toUpperCase()
  .refine((value) => !value.includes('\u0000'), 'Must not contain null characters')
  .refine((value) => value.isWellFormed(), 'Must be well-formed Unicode text');

export const listAuditLogsQuerySchema = z
  .object({
    page: wholeNumber(MAX_PAGE).default('1'),
    limit: wholeNumber(MAX_LIMIT).default('10'),
    actorId: uuid.optional(),
    action: identifier.optional(),
    entityType: identifier.optional(),
    entityId: uuid.optional(),
    outcome: z.enum(AUDIT_OUTCOMES).optional(),
    from: calendarDate.optional(),
    to: calendarDate.optional(),
  })
  // YYYY-MM-DD strings sort in date order.
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: 'Must not be later than to',
    path: ['from'],
  });
