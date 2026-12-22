import { createTracing } from '@pixora/shared-observability';
import pino from 'pino';

import { workerConfig } from './config';
import { createMatchWorker } from './worker';

const config = workerConfig.safeParse({ REDIS_URL: process.env['REDIS_URL'] });
const logger = pino({ name: 'worker' });
const tracing = createTracing('worker');

async function main() {
  if (!config.success) {
    logger.error('REDIS_URL must be a redis:// or rediss:// URL');
    process.exitCode = 1;

    await tracing.shutdown();

    return;
  }

  const { worker, close } = createMatchWorker(config.data.REDIS_URL, logger, tracing);
  let stopping = false;

  function stop() {
    if (stopping) {
      return;
    }

    stopping = true;

    const deadline = setTimeout(() => process.exit(1), 10_000);

    deadline.unref();
    void close()
      .finally(() => tracing.shutdown())
      .catch(() => {
        logger.error('Worker shutdown failed');
        process.exitCode = 1;
      })
      .finally(() => clearTimeout(deadline));
  }

  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  void worker
    .waitUntilReady()
    .then(async () => {
      if (stopping) {
        return;
      }

      logger.info('Match worker ready');

      await worker.run();
    })
    .catch(() => {
      if (stopping) {
        return;
      }

      logger.error('Worker could not run');
      process.exitCode = 1;
      stop();
    });
}

await main().catch(async () => {
  logger.error('Worker could not start');
  process.exitCode = 1;

  await tracing.shutdown();
});
