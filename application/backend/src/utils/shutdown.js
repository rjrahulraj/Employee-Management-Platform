/**
 * Registers SIGTERM and SIGINT handlers for graceful shutdown.
 * Stops accepting new connections, waits for in-flight requests,
 * disconnects Prisma, then exits. Forces exit after timeoutMs.
 *
 * @param {{ server: import('http').Server, logger: import('pino').Logger, timeoutMs: number, prisma?: { $disconnect: () => Promise<void> } }} opts
 */
export function createShutdownHandler({ server, logger, timeoutMs, prisma }) {
  let isShuttingDown = false;

  async function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info({ signal }, 'Graceful shutdown initiated');

    const forceExitTimer = setTimeout(() => {
      logger.error({ timeoutMs }, 'Shutdown timed out — forcing exit');
      process.exit(1);
    }, timeoutMs);

    // Allow the process to exit naturally instead of waiting for the timer
    if (forceExitTimer.unref) forceExitTimer.unref();

    server.close(async () => {
      try {
        if (prisma) {
          await prisma.$disconnect();
          logger.info('Prisma client disconnected');
        }
      } catch (err) {
        logger.error({ err }, 'Error disconnecting Prisma client');
      }
      logger.info('All connections closed — exiting cleanly');
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
