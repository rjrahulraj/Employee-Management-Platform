import { AppError } from '../utils/AppError.js';
import { ERROR_CODES } from '../constants/errorCodes.js';
import { HTTP_STATUS } from '../constants/httpStatus.js';

/**
 * Returns Express middleware that validates req.body, req.params, and req.query
 * against the provided Zod schemas.
 *
 * Unknown fields are stripped (Zod default). On failure, throws AppError with
 * VALIDATION_ERROR code and a details array listing each field and message.
 *
 * @param {{ body?: z.ZodSchema, params?: z.ZodSchema, query?: z.ZodSchema }} schemas
 */
export function validate({ body, params, query } = {}) {
  return (req, _res, next) => {
    const details = [];

    function parseSchema(schema, source, fieldPrefix) {
      if (!schema) return;
      const result = schema.safeParse(source);
      if (!result.success) {
        result.error.issues.forEach((issue) => {
          const field = issue.path.length ? `${fieldPrefix}.${issue.path.join('.')}` : fieldPrefix;
          details.push({ field, message: issue.message });
        });
      } else {
        // Replace source with parsed (stripped) value
        if (fieldPrefix === 'body') req.body = result.data;
        if (fieldPrefix === 'params') req.params = result.data;
        // Express 5 defines req.query as a getter, so plain assignment throws.
        if (fieldPrefix === 'query') {
          Object.defineProperty(req, 'query', { value: result.data, configurable: true });
        }
      }
    }

    parseSchema(body, req.body, 'body');
    parseSchema(params, req.params, 'params');
    parseSchema(query, req.query, 'query');

    if (details.length > 0) {
      return next(
        new AppError(
          HTTP_STATUS.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
          'Validation failed',
          details,
        ),
      );
    }

    next();
  };
}
