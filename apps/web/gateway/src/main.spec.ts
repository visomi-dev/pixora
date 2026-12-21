import { expect, it, vi } from 'vitest';

const { createGatewayApp, error } = vi.hoisted(() => ({
  createGatewayApp: vi.fn(),
  error: vi.fn(),
}));

vi.mock('pino', () => ({ default: () => ({ error }) }));
vi.mock('./app', () => ({ createGatewayApp }));

it.each([
  [
    'malformed origin',
    'http://fixture:synthetic-password@example.test:bad-port',
    'REALTIME_ORIGIN must be a valid HTTP URL',
  ],
  [
    'unsupported protocol',
    'https://fixture:synthetic-password@example.test',
    'REALTIME_ORIGIN must be a valid HTTP URL',
  ],
  ['app setup failure', 'http://fixture:synthetic-password@example.test', 'Gateway could not start'],
])('logs a fixed message for %s', async (_scenario, origin, message) => {
  const exitCode = process.exitCode;

  vi.resetModules();
  error.mockClear();
  createGatewayApp.mockRejectedValue(new Error(origin));
  vi.stubEnv('REALTIME_ORIGIN', origin);

  try {
    await import('./main');

    expect(error.mock.calls).toEqual([[message]]);
    expect(process.exitCode).toBe(1);
  } finally {
    process.exitCode = exitCode;
    vi.unstubAllEnvs();
  }
});
