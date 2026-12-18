import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createShutdownHandler } from '../../src/utils/shutdown.js';

/**
 * Unit tests for Prisma disconnect during graceful shutdown (AC12).
 *
 * Tests that the shutdown handler calls prisma.$disconnect when a fake
 * prisma client is provided, and that the process still exits cleanly
 * when no prisma client is passed (backward compatibility with spec 01 tests).
 */
function buildDeps(timeoutMs = 5000) {
  const server = { close: vi.fn() };
  const mockLogger = { info: vi.fn(), error: vi.fn() };
  const mockPrisma = { $disconnect: vi.fn().mockResolvedValue(undefined) };
  return { server, mockLogger, mockPrisma, timeoutMs };
}

describe('createShutdownHandler: Prisma disconnect (AC12)', () => {
  let handlers;
  let processSpy;
  let exitSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    handlers = {};
    processSpy = vi.spyOn(process, 'on').mockImplementation((event, handler) => {
      handlers[event] = handler;
      return process;
    });
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {});
  });

  afterEach(() => {
    processSpy.mockRestore();
    exitSpy.mockRestore();
    vi.useRealTimers();
  });

  describe('with prisma provided', () => {
    it('calls prisma.$disconnect when server.close callback fires', async () => {
      const { server, mockLogger, mockPrisma, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: mockPrisma });
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(mockPrisma.$disconnect).toHaveBeenCalledOnce();
    });

    it('calls process.exit(0) after prisma.$disconnect resolves', async () => {
      const { server, mockLogger, mockPrisma, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: mockPrisma });
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it('logs that Prisma has disconnected', async () => {
      const { server, mockLogger, mockPrisma, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: mockPrisma });
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      const infoCalls = mockLogger.info.mock.calls.map((c) => JSON.stringify(c));
      expect(infoCalls.some((c) => c.includes('Prisma') || c.includes('prisma'))).toBe(true);
    });

    it('logs an error but still calls process.exit(0) when $disconnect rejects', async () => {
      const { server, mockLogger, timeoutMs } = buildDeps();
      const failingPrisma = {
        $disconnect: vi.fn().mockRejectedValue(new Error('disconnect failed')),
      };

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: failingPrisma });
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(mockLogger.error).toHaveBeenCalled();
      expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it('calls prisma.$disconnect only once when SIGTERM fires twice (idempotent)', async () => {
      const { server, mockLogger, mockPrisma, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: mockPrisma });
      handlers['SIGTERM']();
      handlers['SIGTERM'](); // second signal is ignored

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(mockPrisma.$disconnect).toHaveBeenCalledOnce();
    });

    it('calls prisma.$disconnect only once when SIGTERM then SIGINT fire', async () => {
      const { server, mockLogger, mockPrisma, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs, prisma: mockPrisma });
      handlers['SIGTERM']();
      handlers['SIGINT'](); // second signal ignored

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(mockPrisma.$disconnect).toHaveBeenCalledOnce();
    });
  });

  describe('without prisma (backward compatibility)', () => {
    it('still calls process.exit(0) when no prisma is provided', async () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs }); // no prisma
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await closeCallback();

      expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it('does not throw when no prisma is provided', async () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs }); // no prisma
      handlers['SIGTERM']();

      const closeCallback = server.close.mock.calls[0][0];
      await expect(closeCallback()).resolves.not.toThrow();
    });

    it('calls server.close when SIGTERM fires', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      expect(server.close).toHaveBeenCalledOnce();
    });
  });
});
