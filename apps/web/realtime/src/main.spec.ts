import { expect, it, vi } from 'vitest';

const error = vi.hoisted(() => vi.fn());

vi.mock('pino', () => ({ default: () => ({ error }) }));

it('logs a fixed startup failure when the Redis client rejects the configured URL', async () => {
  const exitCode = process.exitCode;

  vi.stubEnv('HOST', '127.0.0.1');
  vi.stubEnv('PORT', '3001');
  vi.stubEnv('REDIS_URL', 'redis:fixture:synthetic-password@example.test:bad-port');

  try {
    await import('./main');

    expect(error.mock.calls).toEqual([['Realtime could not start']]);
    expect(process.exitCode).toBe(1);
  } finally {
    process.exitCode = exitCode;
    vi.unstubAllEnvs();
  }
});
