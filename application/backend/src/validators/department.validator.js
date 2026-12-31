import { z } from 'zod';

/**
 * Request schemas for department management (Feature 06). Body schemas are
 * strict so that unsupported fields are rejected with 400 instead of silently
 * stripped.
 */

// Far beyond any real page, and small enough that the row offset stays an exact integer.
const MAX_PAGE = 2 ** 31 - 1;
const MAX_LIMIT = 100;

// PostgreSQL text cannot store a NUL character, and a lone UTF-16 surrogate has no UTF-8
// encoding; reject both here rather than fail in the database layer.
const text = z
  .string()
  .trim()
  .refine((value) => !value.includes('\u0000'), 'Must not contain null characters')
  .refine((value) => value.isWellFormed(), 'Must be well-formed Unicode text');

const name = text.pipe(z.string().min(1).max(100));

// An empty or null description means "no description".
const description = text
  .pipe(z.string().max(500))
  .nullable()
  .transform((value) => value || null);

// Query values are strings; a repeated parameter arrives as an array and is rejected.
const wholeNumber = (max) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a whole number')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

export const createDepartmentSchema = z
  .object({ name, description: description.optional() })
  .strict();

export const updateDepartmentSchema = z
  .object({ name: name.optional(), description: description.optional() })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one field is required');

export const updateDepartmentStatusSchema = z.object({ isActive: z.boolean() }).strict();

export const listDepartmentsQuerySchema = z.object({
  page: wholeNumber(MAX_PAGE).default('1'),
  limit: wholeNumber(MAX_LIMIT).default('10'),
  search: text.optional(),
  isActive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const departmentIdParamsSchema = z.object({ id: z.string().uuid() });
