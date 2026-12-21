import { once } from 'node:events';

import { redisUrlSchema } from '@pixora/shared-protocol';
import pino from 'pino';
import { z } from 'zod';

import { createRealtime } from './app';
import { createRedisTransport } from './redis';

const config = z
  .object({
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    REDIS_URL: redisUrlSchema.optional(),
  })
  .safeParse({
    HOST: process.env['HOST'],
    PORT: process.env['PORT'],
    REDIS_URL: process.env['REDIS_URL'],
  });
const logger = pino({ name: 'web-realtime' });

async function main() {
  if (!config.success) {
    logger.error({ fields: config.error.issues.map(({ path }) => path.join('.')) }, 'Invalid realtime config');
    process.exitCode = 1;

    return;
  }

  const { HOST, PORT, REDIS_URL } = config.data;
  const transport = REDIS_URL ? createRedisTransport(REDIS_URL, logger) : undefined;
  const app = createRealtime(logger, transport);
  let stopping = false;

  async function stop() {
    if (stopping) {
      return;
    }

    stopping = true;

    const deadline = setTimeout(() => process.exit(1), 10_000);

    deadline.unref();

    try {
      await app.close().finally(() => transport?.close());
    } finally {
      clearTimeout(deadline);
    }
  }

  const shutdown = () => {
    void stop().catch(() => {
      logger.error('Realtime shutdown failed');
      process.exitCode = 1;
    });
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  try {
    app.server.listen(PORT, HOST);

    await once(app.server, 'listening');

    logger.info({ host: HOST, port: PORT }, 'Realtime listening');
  } catch {
    logger.error('Realtime could not listen');
    process.exitCode = 1;
    shutdown();
  }
}

await main().catch(() => {
  logger.error('Realtime could not start');
  process.exitCode = 1;
});
