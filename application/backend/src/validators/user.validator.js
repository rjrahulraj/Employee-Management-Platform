import { z } from 'zod';
import { ROLES } from '../constants/roles.js';

/**
 * Request schemas for user management (Feature 05). Body schemas are strict so
 * that unsupported fields are rejected with 400 instead of silently stripped.
 */

// Far beyond any real page, and small enough that the row offset stays an exact integer.
const MAX_PAGE = 2 ** 31 - 1;
const MAX_LIMIT = 100;

const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  // PostgreSQL text cannot store a NUL character; reject it here rather than fail in the database.
  .refine((value) => !value.includes('\u0000'), 'Must not contain null characters');

// Same normalization as login, so a stored address can always be matched again.
const email = z.string().trim().toLowerCase().max(254).email();

// Not trimmed: surrounding spaces are part of the password.
const password = z
  .string()
  .regex(/\p{Lu}/u, 'Password must contain an uppercase letter')
  .regex(/\p{Ll}/u, 'Password must contain a lowercase letter')
  .regex(/\p{Nd}/u, 'Password must contain a digit')
  .regex(/[^\p{L}\p{M}\p{N}\s]/u, 'Password must contain a symbol')
  // Counted in code points, so one emoji is one character.
  .refine((value) => [...value].length >= 12, 'Password must be at least 12 characters')
  // bcrypt ignores everything after the 72nd byte.
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes');

const role = z.enum(ROLES);

// Query values are strings; a repeated parameter arrives as an array and is rejected.
const wholeNumber = (max) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a whole number')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

export const createUserSchema = z.object({ name, email, password, role }).strict();

export const updateUserSchema = z
  .object({ name: name.optional(), email: email.optional(), role: role.optional() })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one field is required');

export const updateUserStatusSchema = z.object({ isActive: z.boolean() }).strict();

export const listUsersQuerySchema = z.object({
  page: wholeNumber(MAX_PAGE).default('1'),
  limit: wholeNumber(MAX_LIMIT).default('10'),
  search: z
    .string()
    .trim()
    .toLowerCase()
    .refine((value) => !value.includes('\u0000'), 'Must not contain null characters')
    .optional(),
});

// Lower-cased so that comparing with the caller's own id cannot be bypassed by letter case.
export const userIdParamsSchema = z.object({ id: z.string().uuid().toLowerCase() });
