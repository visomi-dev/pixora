import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import pino from 'pino';

import { createGatewayApp } from './app';

function directory(configured: string | undefined, name: string) {
  return configured ? resolve(configured) : fileURLToPath(new URL(`../${name}/`, import.meta.url));
}

const logger = pino();
const host = process.env['HOST'] ?? '127.0.0.1';
const port = Number(process.env['PORT'] ?? '3000');

try {
  const app = await createGatewayApp({
    logger,
    siteDirectory: directory(process.env['SITE_APP_PATH'], 'site'),
    docsDirectory: directory(process.env['DOCS_APP_PATH'], 'docs'),
    playDirectory: directory(process.env['PLAY_APP_PATH'], 'lantern-harbor'),
  });
  const server = app.listen(port, host, (error) => {
    if (error) {
      logger.error({ err: error }, 'Gateway could not listen');
      process.exitCode = 1;

      return;
    }

    logger.info({ host, port }, 'Gateway listening');

    if (process.env['NX_READY_SIGNAL_SOCKET']) {
      void import('@nx/js/ready-signal')
        .then(({ emitReadySignal }) => emitReadySignal(server))
        .catch(() => logger.warn('Could not signal readiness to Nx'));
    }
  });
  const stop = () => {
    server.close();
    setTimeout(() => server.closeAllConnections(), 5000).unref();
  };

  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  logger.error({ err: error }, 'Gateway could not start');
  process.exitCode = 1;
}
