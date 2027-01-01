import { ACCESS, arrayOf, operation, parameterRef, query, ref, success } from '../helpers.js';

const tag = 'Employees';
const access = ACCESS.ADMIN_OR_HR;
const invalid = '`VALIDATION_ERROR`: invalid input or unreadable body';
const invalidId = '`VALIDATION_ERROR`: the id is not a UUID';
const notFound = '`NOT_FOUND`: no such employee';

const date = { type: 'string', format: 'date' };

const filters = [
  query(
    'search',
    { type: 'string', maxLength: 254 },
    'Case-insensitive partial match on first name, last name, full name, email or employee code',
  ),
  query('departmentId', { type: 'string', format: 'uuid' }, 'Employees of this department'),
  query('isActive', { type: 'boolean' }, 'Only active or only inactive employees'),
  query(
    'designation',
    { type: 'string', minLength: 1, maxLength: 100 },
    'Whole designation, ignoring case',
  ),
  query('dateFrom', date, 'Joined on or after this date; not later than dateTo'),
  query('dateTo', date, 'Joined on or before this date'),
  query(
    'sortBy',
    {
      type: 'string',
      enum: ['firstName', 'lastName', 'employeeCode', 'dateOfJoining', 'createdAt'],
      default: 'createdAt',
    },
    'Sort field',
  ),
  query('sortOrder', { type: 'string', enum: ['asc', 'desc'], default: 'desc' }, 'Sort direction'),
];

export const employeePaths = {
  '/api/v1/employees': {
    post: operation({
      tag,
      summary: 'Create an employee',
      description: 'Creates no login account.',
      access,
      unsafe: true,
      body: ref('CreateEmployeeRequest'),
      responses: success(ref('Employee'), { status: 201, description: 'Created' }),
      errors: {
        400: invalid,
        404: '`NOT_FOUND`: no such department',
        409: '`CONFLICT`: inactive department, or employee code or email already in use',
      },
    }),
    get: operation({
      tag,
      summary: 'Search, filter and list employees',
      access,
      parameters: [parameterRef('Page'), parameterRef('Limit'), ...filters],
      responses: success(arrayOf(ref('Employee')), {
        description: 'A page of employees',
        paginated: true,
      }),
      errors: { 400: '`VALIDATION_ERROR`: invalid query parameter' },
    }),
  },
  '/api/v1/employees/{id}': {
    parameters: [parameterRef('Id')],
    get: operation({
      tag,
      summary: 'Get an employee',
      access,
      responses: success(ref('Employee'), { description: 'The employee' }),
      errors: { 400: invalidId, 404: notFound },
    }),
    patch: operation({
      tag,
      summary: 'Update an employee or move them to another department',
      description: 'At least one field is required.',
      access,
      unsafe: true,
      body: ref('UpdateEmployeeRequest'),
      responses: success(ref('Employee'), { description: 'The updated employee' }),
      errors: {
        400: invalid,
        404: '`NOT_FOUND`: no such employee or department',
        409: '`CONFLICT`: inactive target department, or email already in use',
      },
    }),
  },
  '/api/v1/employees/{id}/status': {
    parameters: [parameterRef('Id')],
    patch: operation({
      tag,
      summary: 'Activate or deactivate an employee',
      access,
      unsafe: true,
      body: ref('StatusRequest'),
      responses: success(ref('Employee'), { description: 'The employee' }),
      errors: {
        400: invalid,
        404: notFound,
        409: '`CONFLICT`: an employee of an inactive department cannot be reactivated',
      },
    }),
  },
};
