import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createTracing } from '@pixora/shared-observability';
import pino from 'pino';

import { createGatewayApp } from './app';
import { loadRealtime } from './realtime-module';

function directory(configured: string | undefined, name: string) {
  return configured ? resolve(configured) : fileURLToPath(new URL(`../${name}/`, import.meta.url));
}

const tracing = createTracing('web-gateway');
const logger = pino({ mixin: tracing.logFields });
const host = process.env['HOST'] ?? '127.0.0.1';
const port = Number(process.env['PORT'] ?? '3000');

async function start() {
  const realtimeAppPath = process.env['REALTIME_APP_PATH'];
  const [app, module] = await Promise.all([
    createGatewayApp({
      logger,
      tracing,
      siteDirectory: directory(process.env['SITE_APP_PATH'], 'site'),
      docsDirectory: directory(process.env['DOCS_APP_PATH'], 'docs'),
      playDirectory: directory(process.env['PLAY_APP_PATH'], 'lantern-harbor'),
    }),
    loadRealtime(
      realtimeAppPath ? pathToFileURL(resolve(realtimeAppPath)) : new URL('../realtime/app.js', import.meta.url),
    ),
  ]);
  const server = createServer(app);
  const realtime = module.attachRealtimeServer(server, {
    logger,
    tracing,
    redisUrl: process.env['REALTIME_REDIS_URL'],
  });
  let stopping = false;

  async function stop() {
    if (stopping) {
      return;
    }

    stopping = true;

    const drain = setTimeout(() => server.closeAllConnections(), 5000);
    const deadline = setTimeout(() => process.exit(1), 10_000);

    drain.unref();
    deadline.unref();

    try {
      await realtime.close().finally(() => tracing.shutdown());
    } finally {
      clearTimeout(drain);
      clearTimeout(deadline);
      process.off('SIGINT', shutdown);
      process.off('SIGTERM', shutdown);
    }
  }

  function shutdown() {
    void stop().catch(() => {
      logger.error('Gateway shutdown failed');
      process.exitCode = 1;
    });
  }

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  try {
    server.listen(port, host);

    await once(server, 'listening');
  } catch {
    logger.error('Gateway could not listen');
    process.exitCode = 1;
    shutdown();

    return;
  }

  logger.info({ host, port }, 'Gateway listening');

  if (process.env['NX_READY_SIGNAL_SOCKET']) {
    void import('@nx/js/ready-signal')
      .then(({ emitReadySignal }) => emitReadySignal(server))
      .catch(() => logger.warn('Could not signal readiness to Nx'));
  }
}

await start().catch(async () => {
  logger.error('Gateway could not start');
  process.exitCode = 1;

  await tracing.shutdown();
});
