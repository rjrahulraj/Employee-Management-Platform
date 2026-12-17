/**
 * Registers SIGTERM and SIGINT handlers for graceful shutdown.
 * Stops accepting new connections, waits for in-flight requests,
 * then exits. Forces exit after timeoutMs.
 *
 * @param {{ server: import('http').Server, logger: import('pino').Logger, timeoutMs: number }} opts
 */
export function createShutdownHandler({ server, logger, timeoutMs }) {
  let isShuttingDown = false;

  function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info({ signal }, 'Graceful shutdown initiated');

    const forceExitTimer = setTimeout(() => {
      logger.error({ timeoutMs }, 'Shutdown timed out — forcing exit');
      process.exit(1);
    }, timeoutMs);

    // Allow the process to exit naturally instead of waiting for the timer
    if (forceExitTimer.unref) forceExitTimer.unref();

    server.close(() => {
      logger.info('All connections closed — exiting cleanly');
      clearTimeout(forceExitTimer);
      process.exit(0);
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
