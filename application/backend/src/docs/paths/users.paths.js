import { ACCESS, arrayOf, operation, parameterRef, query, ref, success } from '../helpers.js';

const tag = 'Users';
const access = ACCESS.ADMIN;
const invalid = '`VALIDATION_ERROR`: invalid input or unreadable body';
const invalidId = '`VALIDATION_ERROR`: the id is not a UUID';
const notFound = '`NOT_FOUND`: no such user';

export const userPaths = {
  '/api/v1/users': {
    post: operation({
      tag,
      summary: 'Create a user',
      access,
      unsafe: true,
      body: ref('CreateUserRequest'),
      responses: success(ref('User'), { status: 201, description: 'Created' }),
      errors: { 400: invalid, 409: '`CONFLICT`: the email is already in use' },
    }),
    get: operation({
      tag,
      summary: 'List users, newest first',
      access,
      parameters: [
        parameterRef('Page'),
        parameterRef('Limit'),
        query('search', { type: 'string' }, 'Case-insensitive partial match on email'),
      ],
      responses: success(arrayOf(ref('User')), { description: 'A page of users', paginated: true }),
      errors: { 400: '`VALIDATION_ERROR`: invalid query parameter' },
    }),
  },
  '/api/v1/users/{id}': {
    parameters: [parameterRef('Id')],
    get: operation({
      tag,
      summary: 'Get a user',
      access,
      responses: success(ref('User'), { description: 'The user' }),
      errors: { 400: invalidId, 404: notFound },
    }),
    patch: operation({
      tag,
      summary: 'Update name, email or role',
      description:
        'At least one field is required. A role change revokes the sessions of the user.',
      access,
      unsafe: true,
      body: ref('UpdateUserRequest'),
      responses: success(ref('User'), { description: 'The updated user' }),
      errors: {
        400: invalid,
        404: notFound,
        409: '`CONFLICT`: the email is in use, or no active administrator would remain',
      },
    }),
  },
  '/api/v1/users/{id}/status': {
    parameters: [parameterRef('Id')],
    patch: operation({
      tag,
      summary: 'Activate or deactivate a user',
      description: 'Deactivation revokes the sessions of the user.',
      access,
      unsafe: true,
      body: ref('StatusRequest'),
      responses: success(ref('User'), { description: 'The user' }),
      errors: {
        400: invalid,
        404: notFound,
        409: '`CONFLICT`: self-deactivation, or no active administrator would remain',
      },
    }),
  },
};
