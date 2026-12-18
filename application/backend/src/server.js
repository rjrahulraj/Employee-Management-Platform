import { createApp } from './app.js';
import config from './config/index.js';
import logger from './utils/logger.js';
import { createShutdownHandler } from './utils/shutdown.js';
import prisma from './config/prisma.js';

const app = createApp();

const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT, env: config.NODE_ENV }, 'Server listening');
});

createShutdownHandler({ server, logger, timeoutMs: config.SHUTDOWN_TIMEOUT_MS, prisma });
