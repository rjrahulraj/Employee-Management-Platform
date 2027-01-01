import { ROLES } from '../constants/roles.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { AUDIT_CHANGED_FIELDS, AUDIT_OUTCOMES } from '../constants/audit.js';
import { arrayOf, object, ref } from './helpers.js';

/**
 * Component schemas of the OpenAPI document. Response schemas list every field the
 * API returns; request schemas mirror src/validators, so change them together.
 */

const uuid = { type: 'string', format: 'uuid' };
const timestamp = { type: 'string', format: 'date-time' };
const date = { type: 'string', format: 'date' };
const boolean = { type: 'boolean' };
const count = { type: 'integer', minimum: 0 };
const role = { type: 'string', enum: [...ROLES] };

// Request fields. Text is trimmed before its length is checked.
const email = { type: 'string', format: 'email', maxLength: 254, description: 'Stored lower case' };
const shortText = { type: 'string', minLength: 1, maxLength: 100, description: 'Trimmed' };
const description = {
  type: ['string', 'null'],
  maxLength: 500,
  description: 'Trimmed. An empty string or null means no description',
};
const employeeCode = {
  type: 'string',
  minLength: 1,
  maxLength: 20,
  description: 'Trimmed and upper-cased; unique; cannot be changed later',
};
const phone = {
  type: ['string', 'null'],
  pattern: '^\\+?\\d{7,15}$',
  description: '7 to 15 digits, optionally starting with "+". Null means no phone number',
};
const newPassword = {
  type: 'string',
  format: 'password',
  minLength: 12,
  maxLength: 72,
  description:
    'At least 12 characters and at most 72 UTF-8 bytes, with an uppercase letter, a lowercase ' +
    'letter, a digit and a symbol. Not trimmed',
};

const userFields = { name: shortText, email, password: newPassword, role };
const departmentFields = { name: shortText, description };
const employeeFields = {
  firstName: shortText,
  lastName: shortText,
  email,
  phone,
  departmentId: uuid,
  designation: shortText,
  dateOfJoining: { ...date, description: 'A real calendar date, YYYY-MM-DD' },
};

// Request bodies reject fields they do not list.
const strictBody = (properties, optional) =>
  object(properties, { optional, additionalProperties: false });

const partialBody = (properties) => ({
  ...strictBody(properties, Object.keys(properties)),
  minProperties: 1,
});

const counts = { total: count, active: count, inactive: count };

const transition = (value) => object({ from: value, to: value });

export const schemas = {
  ErrorResponse: object({
    success: { type: 'boolean', const: false },
    message: { type: 'string' },
    error: object(
      {
        code: { type: 'string', enum: Object.values(ERROR_CODES) },
        details: {
          ...arrayOf(object({ field: { type: 'string' }, message: { type: 'string' } })),
          description: 'May be present for validation errors and duplicate values',
        },
        requestId: { type: 'string', description: 'Same value as the X-Request-Id header' },
      },
      { optional: ['details'] },
    ),
  }),
  PaginationMeta: object({
    page: { type: 'integer', minimum: 1 },
    limit: { type: 'integer', minimum: 1 },
    total: count,
    totalPages: count,
  }),

  AuthUser: object({ id: uuid, email: { type: 'string', format: 'email' }, role }),
  User: object({
    id: uuid,
    name: { type: 'string' },
    email: { type: 'string', format: 'email' },
    role,
    isActive: boolean,
    createdAt: timestamp,
    updatedAt: timestamp,
  }),
  Department: object({
    id: uuid,
    name: { type: 'string' },
    description: { type: ['string', 'null'] },
    isActive: boolean,
    createdAt: timestamp,
    updatedAt: timestamp,
  }),
  Employee: object({
    id: uuid,
    employeeCode: { type: 'string' },
    firstName: { type: 'string' },
    lastName: { type: 'string' },
    email: { type: 'string', format: 'email' },
    phone: { type: ['string', 'null'] },
    designation: { type: 'string' },
    dateOfJoining: date,
    isActive: boolean,
    departmentId: uuid,
    department: object({ id: uuid, name: { type: 'string' }, isActive: boolean }),
    createdAt: timestamp,
    updatedAt: timestamp,
  }),
  AuditLog: object({
    id: uuid,
    actorId: {
      type: ['string', 'null'],
      format: 'uuid',
      description: 'User who acted; null when unknown, as for a failed login',
    },
    action: { type: 'string' },
    entityType: { type: 'string' },
    entityId: { type: ['string', 'null'] },
    outcome: { type: 'string', enum: [...AUDIT_OUTCOMES] },
    metadata: {
      type: ['object', 'null'],
      description: 'Names of changed fields and role or department transitions, never other values',
      properties: {
        changedFields: arrayOf({ type: 'string', enum: [...AUDIT_CHANGED_FIELDS] }),
        role: transition(role),
        departmentId: transition(uuid),
      },
      additionalProperties: false,
    },
    createdAt: timestamp,
  }),

  DashboardOverview: object({
    employees: object(counts),
    departments: object(counts),
    users: object({
      ...counts,
      byRole: object(Object.fromEntries(ROLES.map((name) => [name, count]))),
    }),
  }),
  DepartmentHeadcount: object({
    departmentId: uuid,
    departmentName: { type: 'string' },
    employeeCount: count,
  }),
  JoiningTrend: object({
    period: { type: 'string', description: 'YYYY-MM or YYYY, following groupBy' },
    count,
  }),

  Liveness: object({
    status: { type: 'string', enum: ['ok'] },
    uptime: { type: 'number', description: 'Seconds since the process started' },
    timestamp,
  }),
  Readiness: object({ status: { type: 'string', enum: ['ready'] } }),
  LoginResult: object({ user: ref('AuthUser') }),

  // Unlike the other bodies, login ignores unlisted fields and applies no password rules.
  LoginRequest: object({
    email,
    password: { type: 'string', format: 'password', minLength: 1, maxLength: 128 },
  }),
  CreateUserRequest: strictBody(userFields),
  UpdateUserRequest: partialBody({ name: shortText, email, role }),
  StatusRequest: strictBody({ isActive: boolean }),
  CreateDepartmentRequest: strictBody(departmentFields, ['description']),
  UpdateDepartmentRequest: partialBody(departmentFields),
  CreateEmployeeRequest: strictBody({ employeeCode, ...employeeFields }, ['phone']),
  UpdateEmployeeRequest: partialBody(employeeFields),
};
