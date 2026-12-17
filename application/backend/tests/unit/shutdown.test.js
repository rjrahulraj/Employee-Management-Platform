import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createShutdownHandler } from '../../src/utils/shutdown.js';

/**
 * Builds mock dependencies for createShutdownHandler.
 * Provides a fake server with a controllable close() callback.
 */
function buildDeps(timeoutMs = 5000) {
  const server = { close: vi.fn() };
  const mockLogger = { info: vi.fn(), error: vi.fn() };
  return { server, mockLogger, timeoutMs };
}

describe('createShutdownHandler (AC15)', () => {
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

  describe('handler registration', () => {
    it('registers a SIGTERM handler', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });

      expect(handlers['SIGTERM']).toBeTypeOf('function');
    });

    it('registers a SIGINT handler', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });

      expect(handlers['SIGINT']).toBeTypeOf('function');
    });
  });

  describe('SIGTERM signal', () => {
    it('calls server.close when SIGTERM is received', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      expect(server.close).toHaveBeenCalledOnce();
    });

    it('calls process.exit(0) after server.close callback fires', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      // Simulate server finishing gracefully
      const closeCallback = server.close.mock.calls[0][0];
      closeCallback();

      expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it('does not call process.exit before the close callback fires', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      // close callback has NOT been called yet
      expect(exitSpy).not.toHaveBeenCalled();
    });
  });

  describe('SIGINT signal', () => {
    it('calls server.close when SIGINT is received', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGINT']();

      expect(server.close).toHaveBeenCalledOnce();
    });

    it('calls process.exit(0) after server.close callback fires for SIGINT', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGINT']();

      const closeCallback = server.close.mock.calls[0][0];
      closeCallback();

      expect(exitSpy).toHaveBeenCalledWith(0);
    });
  });

  describe('forced exit after timeout', () => {
    it('calls process.exit(1) after timeoutMs when server.close never completes', () => {
      const { server, mockLogger, timeoutMs } = buildDeps(3000);

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      // server.close is called but its callback is never invoked (stuck connections)
      expect(exitSpy).not.toHaveBeenCalled();

      // Advance fake timers past the timeout
      vi.advanceTimersByTime(3001);

      expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('does not force exit before the timeout elapses', () => {
      const { server, mockLogger, timeoutMs } = buildDeps(3000);

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });
      handlers['SIGTERM']();

      vi.advanceTimersByTime(2999); // just before timeout

      expect(exitSpy).not.toHaveBeenCalled();
    });
  });

  describe('idempotency: second signal is ignored', () => {
    it('calls server.close only once when SIGTERM is emitted twice', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });

      handlers['SIGTERM']();
      handlers['SIGTERM'](); // second call should be ignored

      expect(server.close).toHaveBeenCalledOnce();
    });

    it('calls server.close only once when SIGTERM then SIGINT are emitted', () => {
      const { server, mockLogger, timeoutMs } = buildDeps();

      createShutdownHandler({ server, logger: mockLogger, timeoutMs });

      handlers['SIGTERM']();
      handlers['SIGINT'](); // second signal should be ignored

      expect(server.close).toHaveBeenCalledOnce();
    });
  });
});
