import prisma from '../config/prisma.js';

const READINESS_TIMEOUT_MS = 2000;

/**
 * Checks database connectivity with a 2-second timeout.
 * Returns true if the DB responds, false otherwise.
 */
export async function checkDatabaseReady() {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Database readiness check timed out')), READINESS_TIMEOUT_MS),
  );

  try {
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeoutPromise]);
    return true;
  } catch {
    return false;
  }
}
