import { PrismaClient } from '@prisma/client';

/**
 * Shared Prisma client instance.
 * Import this wherever DB access is needed; do not create new PrismaClient instances.
 * Disconnected during graceful shutdown (shutdown.js).
 */
const prisma = new PrismaClient();

export default prisma;
