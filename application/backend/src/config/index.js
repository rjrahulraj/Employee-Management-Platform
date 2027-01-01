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
    // Any other text would silently become a hop count of NaN in app.js.
    TRUST_PROXY: z
      .string()
      .regex(/^(true|false|\d+)$/, 'TRUST_PROXY must be "true", "false" or a hop count')
      .default('false'),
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

    // --- Authentication (Feature 03) ---
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters')
      .refine((val) => val !== PLACEHOLDER_JWT_ACCESS_SECRET, {
        message: 'JWT_ACCESS_SECRET must not be the placeholder value from .env.example',
      }),
    JWT_ISSUER: z.string().min(1, 'JWT_ISSUER must not be empty').default('employee-platform-api'),
    JWT_AUDIENCE: z
      .string()
      .min(1, 'JWT_AUDIENCE must not be empty')
      .default('employee-platform-web'),
    ACCESS_TOKEN_TTL: z
      .string()
      .default('15m')
      .refine((val) => /^\d+[smh]$/.test(val), {
        message: 'ACCESS_TOKEN_TTL must match <n>s|m|h (e.g. "15m")',
      })
      .refine((val) => accessTokenTtlSeconds(val) >= 60 && accessTokenTtlSeconds(val) <= 3600, {
        message: 'ACCESS_TOKEN_TTL must be between 60 seconds and 3600 seconds (1 hour)',
      }),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    ACCESS_COOKIE_NAME: z.string().min(1).default('accessToken'),
    REFRESH_COOKIE_NAME: z.string().min(1).default('refreshToken'),
    // Strict on purpose: a typo must not silently turn the Secure attribute off.
    COOKIE_SECURE: z.enum(['true', 'false']).optional(),
    COOKIE_SAME_SITE: z.enum(['strict', 'lax']).default('strict'),

    // --- Auth rate limiting (Feature 04), per client IP ---
    // Capped at a day; very large values overflow the limiter's timer.
    AUTH_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().max(1440).default(15),
    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),

    // --- API documentation (Feature 11) ---
    API_DOCS_ENABLED: z.enum(['true', 'false']).optional(),
  })
  .transform((data) => ({
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
    COOKIE_SECURE:
      data.COOKIE_SECURE !== undefined
        ? data.COOKIE_SECURE === 'true'
        : data.NODE_ENV === 'production',
    // Published in production only on explicit request.
    API_DOCS_ENABLED:
      data.API_DOCS_ENABLED !== undefined
        ? data.API_DOCS_ENABLED === 'true'
        : data.NODE_ENV !== 'production',
  }));

// Stock placeholder value shipped in .env.example; rejected even though it is long enough.
const PLACEHOLDER_JWT_ACCESS_SECRET =
  'REPLACE_WITH_YOUR_OWN_SECRET_REPLACE_WITH_YOUR_OWN_SECRET_VALUE';

// Converts an ACCESS_TOKEN_TTL string like "15m" into whole seconds for bounds checking.
function accessTokenTtlSeconds(value) {
  const match = /^(\d+)([smh])$/.exec(value);
  if (!match) return NaN;
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === 's' ? 1 : unit === 'm' ? 60 : 3600;
  return amount * multiplier;
}

function getDatabaseName(url) {
  try {
    const parsed = new URL(url);
    // pathname is like /dbname
    return parsed.pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

// More hops than the real proxy chain lets clients choose the IP that rate limits see.
const MAX_PRODUCTION_PROXY_HOPS = 5;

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

  if (config.NODE_ENV === 'production') {
    const unsafe = [];
    if (!config.COOKIE_SECURE) {
      unsafe.push('COOKIE_SECURE=false would send the auth cookies over plain HTTP');
    }
    // Trusting every hop lets clients spoof their IP address and evade rate limits.
    if (config.TRUST_PROXY === 'true') {
      unsafe.push('TRUST_PROXY=true is not allowed; set the number of proxy hops');
    }
    // "true" and "false" become NaN here, which is never above the limit.
    if (Number(config.TRUST_PROXY) > MAX_PRODUCTION_PROXY_HOPS) {
      unsafe.push(`TRUST_PROXY must not exceed ${MAX_PRODUCTION_PROXY_HOPS} proxy hops`);
    }
    if (unsafe.length > 0) {
      // eslint-disable-next-line no-console
      console.error(
        `Configuration error — startup aborted in production:\n  ${unsafe.join('\n  ')}`,
      );
      process.exit(1);
    }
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
