import { ACCESS, arrayOf, operation, parameterRef, query, ref, success } from '../helpers.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES, AUDIT_OUTCOMES } from '../../constants/audit.js';

const uuid = { type: 'string', format: 'uuid' };
const date = { type: 'string', format: 'date' };
const listed = (values) => Object.values(values).join(', ');

export const auditLogPaths = {
  '/api/v1/audit-logs': {
    get: operation({
      tag: 'Audit logs',
      summary: 'List audit events, newest first',
      description: 'Records are read-only. All filters given must match.',
      access: ACCESS.ADMIN,
      parameters: [
        parameterRef('Page'),
        parameterRef('Limit'),
        query('actorId', uuid, 'User who acted'),
        query('action', { type: 'string' }, `One of: ${listed(AUDIT_ACTIONS)}`),
        query('entityType', { type: 'string' }, `One of: ${listed(AUDIT_ENTITY_TYPES)}`),
        query('entityId', uuid, 'Record acted on'),
        query('outcome', { type: 'string', enum: [...AUDIT_OUTCOMES] }, 'Result of the action'),
        query('from', date, 'First UTC day, inclusive; not later than to'),
        query('to', date, 'Last UTC day, inclusive'),
      ],
      responses: success(arrayOf(ref('AuditLog')), {
        description: 'A page of audit events',
        paginated: true,
      }),
      errors: { 400: '`VALIDATION_ERROR`: invalid query parameter' },
    }),
  },
};
