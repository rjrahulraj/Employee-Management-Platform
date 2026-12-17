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
  })
  .transform((data) => ({
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  }));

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

  return Object.freeze(config);
}

const config = loadConfig();

export default config;
