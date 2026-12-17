import { z } from 'zod';

// Load .env file only in non-production environments
if (process.env.NODE_ENV !== 'production') {
  const { default: dotenv } = await import('dotenv');
  dotenv.config();
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.string().optional(),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((val) =>
        val
          ? val
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean)
          : [],
      ),
    CORS_CREDENTIALS: z
      .string()
      .default('false')
      .transform((v) => v === 'true'),
    TRUST_PROXY: z.string().default('false'),
    BODY_LIMIT: z.string().default('100kb'),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
    DATABASE_URL: z
      .string()
      .min(1)
      .refine((url) => url.startsWith('postgresql://') || url.startsWith('postgres://'), {
        message:
          'DATABASE_URL must be a valid PostgreSQL connection string (postgresql:// or postgres://)',
      }),
    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  })
  .transform((data) => ({
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  }));

function getDatabaseName(url) {
  try {
    const parsed = new URL(url);
    // pathname is like /dbname
    return parsed.pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

function loadConfig() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join('.') || 'env'}: ${i.message}`)
      .join('\n');
    // eslint-disable-next-line no-console
    console.error(`Configuration error — startup aborted:\n${issues}`);
    process.exit(1);
  }

  const config = result.data;

  // Cross-field validation: wildcard CORS is never allowed in production
  if (config.NODE_ENV === 'production' && config.CORS_ORIGINS.includes('*')) {
    // eslint-disable-next-line no-console
    console.error(
      'Configuration error — startup aborted: CORS_ORIGINS=* is not allowed in production',
    );
    process.exit(1);
  }

  // Test-DB guard: in test mode, the database name must end with _test
  if (config.NODE_ENV === 'test') {
    const dbName = getDatabaseName(config.DATABASE_URL);
    if (!dbName.endsWith('_test')) {
      // eslint-disable-next-line no-console
      console.error(
        `Configuration error — startup aborted: DATABASE_URL in test mode must target a database whose name ends with "_test" (got: "${dbName}"). Set DATABASE_URL in .env.test to a _test database.`,
      );
      process.exit(1);
    }
  }

  return Object.freeze(config);
}

const config = loadConfig();

export default config;
