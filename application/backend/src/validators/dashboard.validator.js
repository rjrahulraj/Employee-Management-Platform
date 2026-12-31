import { z } from 'zod';
import { calendarDate, wholeNumber } from './employee.validator.js';

/**
 * Query schemas for the dashboard (Feature 09). Unknown parameters are stripped.
 * The overview and distribution endpoints take no parameters, so they need no schema.
 */

const MAX_RECENT_LIMIT = 20;

export const joiningTrendsQuerySchema = z
  .object({
    from: calendarDate.optional(),
    to: calendarDate.optional(),
    groupBy: z.enum(['month', 'year']).default('month'),
  })
  // YYYY-MM-DD strings sort in date order.
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: 'Must not be later than to',
    path: ['from'],
  });

export const recentEmployeesQuerySchema = z.object({
  limit: wholeNumber(MAX_RECENT_LIMIT).default('5'),
});
