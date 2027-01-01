import { ACCESS, arrayOf, operation, parameterRef, query, ref, success } from '../helpers.js';

const tag = 'Departments';
const invalid = '`VALIDATION_ERROR`: invalid input or unreadable body';
const invalidId = '`VALIDATION_ERROR`: the id is not a UUID';
const notFound = '`NOT_FOUND`: no such department';
const duplicate = '`CONFLICT`: a department with this name already exists, ignoring case';

export const departmentPaths = {
  '/api/v1/departments': {
    post: operation({
      tag,
      summary: 'Create a department',
      access: ACCESS.ADMIN,
      unsafe: true,
      body: ref('CreateDepartmentRequest'),
      responses: success(ref('Department'), { status: 201, description: 'Created' }),
      errors: { 400: invalid, 409: duplicate },
    }),
    get: operation({
      tag,
      summary: 'List departments, newest first',
      access: ACCESS.ADMIN_OR_HR,
      parameters: [
        parameterRef('Page'),
        parameterRef('Limit'),
        query('search', { type: 'string' }, 'Case-insensitive partial match on name'),
        query('isActive', { type: 'boolean' }, 'Only active or only inactive departments'),
      ],
      responses: success(arrayOf(ref('Department')), {
        description: 'A page of departments',
        paginated: true,
      }),
      errors: { 400: '`VALIDATION_ERROR`: invalid query parameter' },
    }),
  },
  '/api/v1/departments/{id}': {
    parameters: [parameterRef('Id')],
    get: operation({
      tag,
      summary: 'Get a department',
      access: ACCESS.ADMIN_OR_HR,
      responses: success(ref('Department'), { description: 'The department' }),
      errors: { 400: invalidId, 404: notFound },
    }),
    patch: operation({
      tag,
      summary: 'Update name or description',
      description: 'At least one field is required.',
      access: ACCESS.ADMIN,
      unsafe: true,
      body: ref('UpdateDepartmentRequest'),
      responses: success(ref('Department'), { description: 'The updated department' }),
      errors: { 400: invalid, 404: notFound, 409: duplicate },
    }),
  },
  '/api/v1/departments/{id}/status': {
    parameters: [parameterRef('Id')],
    patch: operation({
      tag,
      summary: 'Activate or deactivate a department',
      access: ACCESS.ADMIN,
      unsafe: true,
      body: ref('StatusRequest'),
      responses: success(ref('Department'), { description: 'The department' }),
      errors: {
        400: invalid,
        404: notFound,
        409: '`CONFLICT`: a department with active employees cannot be deactivated',
      },
    }),
  },
};
