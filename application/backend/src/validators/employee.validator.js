import { z } from 'zod';

/**
 * Request schemas for employee management (Feature 07). Body schemas are strict
 * so that unsupported fields are rejected with 400 instead of silently stripped.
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

// First name, last name and designation.
const shortText = text.pipe(z.string().min(1).max(100));

// The length is checked after upper-casing, which can lengthen a string ("ß" becomes "SS")
// and so overflow the column.
const employeeCode = text.transform((value) => value.toUpperCase()).pipe(z.string().min(1).max(20));

const email = z.string().trim().toLowerCase().max(254).email();

// Null means "no phone number"; an empty string is rejected.
const phone = z
  .string()
  .regex(/^\+?\d{7,15}$/, 'Must be 7 to 15 digits, optionally starting with +')
  .nullable();

// Lower-cased so that it compares equal to the stored id whatever case the caller used.
const uuid = z.string().uuid().toLowerCase();

// JavaScript rolls "2026-02-30" over into March, so a real date must survive a round trip.
// Year 0000 is refused because PostgreSQL has no such year.
function isCalendarDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !value.startsWith('0000') &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be a date in YYYY-MM-DD format')
  .refine(isCalendarDate, 'Must be a valid calendar date');

// Query values are strings; a repeated parameter arrives as an array and is rejected.
export const wholeNumber = (max) =>
  z
    .string()
    .regex(/^\d+$/, 'Must be a whole number')
    .transform(Number)
    .pipe(z.number().min(1).max(max));

export const createEmployeeSchema = z
  .object({
    employeeCode,
    firstName: shortText,
    lastName: shortText,
    email,
    phone: phone.optional(),
    departmentId: uuid,
    designation: shortText,
    dateOfJoining: calendarDate,
  })
  .strict();

// employeeCode is absent on purpose: it cannot change after creation.
export const updateEmployeeSchema = z
  .object({
    firstName: shortText.optional(),
    lastName: shortText.optional(),
    email: email.optional(),
    phone: phone.optional(),
    departmentId: uuid.optional(),
    designation: shortText.optional(),
    dateOfJoining: calendarDate.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one field is required');

export const updateEmployeeStatusSchema = z.object({ isActive: z.boolean() }).strict();

// Unknown parameters are stripped rather than rejected, so existing callers keep working.
export const listEmployeesQuerySchema = z
  .object({
    page: wholeNumber(MAX_PAGE).default('1'),
    limit: wholeNumber(MAX_LIMIT).default('10'),
    // May be empty after trimming, which means "no search". No searched column is longer
    // than the email.
    search: text.pipe(z.string().max(254)).optional(),
    departmentId: uuid.optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    designation: shortText.optional(),
    dateFrom: calendarDate.optional(),
    dateTo: calendarDate.optional(),
    // An allowlist: callers must not be able to order by an arbitrary column.
    sortBy: z
      .enum(['firstName', 'lastName', 'employeeCode', 'dateOfJoining', 'createdAt'])
      .default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  // YYYY-MM-DD strings sort in date order.
  .refine(({ dateFrom, dateTo }) => !dateFrom || !dateTo || dateFrom <= dateTo, {
    message: 'Must not be later than dateTo',
    path: ['dateFrom'],
  });

export const employeeIdParamsSchema = z.object({ id: uuid });
