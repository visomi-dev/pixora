import { expect, it, vi } from 'vitest';

const { attachRealtimeServer, createGatewayApp, error, loadRealtime } = vi.hoisted(() => ({
  attachRealtimeServer: vi.fn(),
  createGatewayApp: vi.fn(),
  error: vi.fn(),
  loadRealtime: vi.fn(),
}));

vi.mock('pino', () => ({ default: () => ({ error }) }));
vi.mock('./app', () => ({ createGatewayApp }));
vi.mock('./realtime-module', () => ({ loadRealtime }));

it.each(['app setup', 'realtime load', 'realtime attach'])('logs a fixed message for %s failure', async (phase) => {
  const exitCode = process.exitCode;
  const failure = new Error('redis://fixture:synthetic-password@example.test');

  vi.resetModules();
  vi.resetAllMocks();
  createGatewayApp.mockResolvedValue(vi.fn());
  loadRealtime.mockResolvedValue({ attachRealtimeServer });
  vi.stubEnv('REALTIME_REDIS_URL', failure.message);

  if (phase === 'app setup') {
    createGatewayApp.mockRejectedValue(failure);
  } else if (phase === 'realtime load') {
    loadRealtime.mockRejectedValue(failure);
  } else {
    attachRealtimeServer.mockImplementation(() => {
      throw failure;
    });
  }

  try {
    await import('./main');

    expect(error.mock.calls).toEqual([['Gateway could not start']]);
    expect(process.exitCode).toBe(1);

    if (phase === 'realtime attach') {
      expect(attachRealtimeServer).toHaveBeenCalledWith(expect.anything(), {
        logger: { error },
        redisUrl: failure.message,
        tracing: expect.any(Object),
      });
    }
  } finally {
    process.exitCode = exitCode;
    vi.unstubAllEnvs();
  }
});
