import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';

/**
 * Operational documentation (Feature 11): .env.example lists every variable the
 * application and the seed read, holds no real secret, and README.md says where
 * the API documentation is.
 */

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const SEED_VARIABLES = [
  'SEED_ADMIN_EMAIL',
  'SEED_ADMIN_PASSWORD',
  'SEED_HR_EMAIL',
  'SEED_HR_PASSWORD',
];

const PLACEHOLDER = /REPLACE|CHANGE_?ME|YOUR|PLACEHOLDER|EXAMPLE|<.*>/i;

/** "KEY=value" lines; commented-out examples such as "# KEY=value" count too. */
function exampleEntries() {
  return read('.env.example')
    .split(/\r?\n/)
    .map((line) => /^\s*(#\s*)?([A-Z][A-Z0-9_]*)=(.*)$/.exec(line))
    .filter(Boolean)
    .map(([, comment, key, value]) => ({
      key,
      value: value.trim().replace(/^(['"])(.*)\1$/, '$2'),
      commented: Boolean(comment),
    }));
}

describe('.env.example', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.doUnmock('dotenv');
    vi.restoreAllMocks();
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  });

  async function loadConfig() {
    vi.resetModules();
    vi.doMock('dotenv', () => ({ default: { config: vi.fn() } }));
    const { default: config } = await import('../../src/config/index.js');
    return config;
  }

  it('lists every variable read by the application and the seed', async () => {
    const config = await loadConfig();
    const expected = [
      ...Object.keys(config),
      ...SEED_VARIABLES,
      'API_DOCS_ENABLED',
      'COOKIE_SECURE',
    ];
    const listed = new Set(exampleEntries().map((entry) => entry.key));

    const missing = [...new Set(expected)].filter((key) => !listed.has(key));

    expect(missing).toEqual([]);
  });

  it('holds only placeholders for secrets and credentials', () => {
    for (const { key, value } of exampleEntries()) {
      if (/SECRET|PASSWORD/.test(key) && value) {
        expect(PLACEHOLDER.test(value), `${key} must be a placeholder`).toBe(true);
      }
      if (/_EMAIL$/.test(key) && value) {
        expect(value, key).toMatch(/@example\.(com|org|net)$|</);
      }
      if (key === 'DATABASE_URL') {
        expect(['localhost', '127.0.0.1']).toContain(new URL(value).hostname);
      }
    }
  });

  it('starts a development server once the JWT secret is replaced', async () => {
    const entries = exampleEntries();
    for (const { key } of entries) delete process.env[key];
    for (const { key, value, commented } of entries) {
      if (!commented) process.env[key] = value;
    }
    process.env.NODE_ENV = 'development';
    process.env.JWT_ACCESS_SECRET = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6';
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const config = await loadConfig();

    expect(exit).not.toHaveBeenCalled();
    expect(config.NODE_ENV).toBe('development');
  });
});

describe('README.md', () => {
  it('says how to reach the API documentation', () => {
    expect(read('README.md')).toContain('/api/docs');
  });
});
