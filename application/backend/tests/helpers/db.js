import prisma from '../../src/config/prisma.js';

/**
 * Guards: refuse to operate outside a _test database.
 * Call at the start of any helper that modifies data.
 */
function assertTestDatabase() {
  const url = process.env.DATABASE_URL ?? '';
  let dbName = '';
  try {
    dbName = new URL(url).pathname.replace(/^\//, '');
  } catch {
    // malformed URL
  }
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `resetDb refused: DATABASE_URL must target a "_test" database (got: "${dbName}")`,
    );
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('resetDb refused: cannot run in production');
  }
}

/**
 * Truncates all data tables in dependency order.
 * Safe to call in beforeEach; relies on test-DB guard.
 */
export async function resetDb() {
  assertTestDatabase();
  // Truncate in reverse FK order: refresh_tokens, audit_logs and employees first
  // (FK dependents), then users and departments
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE refresh_tokens, audit_logs, employees, users, departments RESTART IDENTITY CASCADE',
  );
}

export { prisma };
