import { execSync } from 'child_process';

/**
 * Runs before any integration tests.
 * Applies pending migrations to the test DB and verifies the guard.
 */
export async function setup() {
  const url = process.env.DATABASE_URL ?? '';
  let dbName = '';
  try {
    dbName = new URL(url).pathname.replace(/^\//, '');
  } catch {
    // malformed URL
  }

  if (!dbName.endsWith('_test')) {
    throw new Error(
      `globalSetup refused: DATABASE_URL must target a "_test" database (got: "${dbName}"). Set DATABASE_URL to a _test database before running integration tests.`,
    );
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('globalSetup refused: cannot run in production');
  }

  // Apply all pending migrations to the test database
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env },
  });
}
