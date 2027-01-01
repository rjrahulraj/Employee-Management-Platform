import { ACCESS, errorResponse, operation, ref, success } from '../helpers.js';

/** Health checks and the document itself. All public. */

const liveness = (summary) => ({
  get: operation({
    tag: 'Health',
    summary,
    description: 'Confirms that the process is running. Does not use the database.',
    access: ACCESS.PUBLIC,
    database: false,
    responses: success(ref('Liveness'), { description: 'The service is running' }),
  }),
});

const readiness = (summary) => ({
  get: operation({
    tag: 'Health',
    summary,
    description: 'Verifies that the database answers within 2 seconds.',
    access: ACCESS.PUBLIC,
    database: false,
    responses: {
      ...success(ref('Readiness'), { description: 'Ready to serve requests' }),
      503: errorResponse('`SERVICE_UNAVAILABLE`: not ready'),
    },
  }),
});

export const systemPaths = {
  '/health/live': liveness('Liveness'),
  '/health/ready': readiness('Readiness'),
  '/api/v1/health': liveness('Liveness (versioned path)'),
  '/api/v1/health/ready': readiness('Readiness (versioned path)'),
  '/api/v1/openapi.json': {
    get: operation({
      tag: 'Documentation',
      summary: 'This OpenAPI document',
      description: 'Not available when API documentation is disabled.',
      access: ACCESS.PUBLIC,
      database: false,
      responses: {
        200: {
          description: 'The document itself, without the success envelope',
          content: {
            'application/json': { schema: { type: 'object', additionalProperties: true } },
          },
        },
      },
    }),
  },
};
