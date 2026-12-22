import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';

import { realtimePolling } from './realtime-module';
import { loadSite, loadStaticApp } from './site-module';

export type GatewayOptions = {
  logger: Logger;
  siteDirectory: string;
  docsDirectory: string;
  playDirectory: string;
  realtimeOrigin?: URL;
};

export async function createGatewayApp({
  logger,
  siteDirectory,
  docsDirectory,
  playDirectory,
  realtimeOrigin,
}: GatewayOptions): Promise<Express> {
  const [site, docs, play] = await Promise.all([
    loadSite(siteDirectory),
    loadStaticApp(docsDirectory),
    loadStaticApp(playDirectory),
  ]);
  const app = express();

  app.set('strict routing', true);
  app.set('case sensitive routing', true);
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    const start = performance.now();

    response.set('Cache-Control', 'no-cache');
    response.once('finish', () => {
      logger.info(
        { status: response.statusCode, durationMs: Math.round(performance.now() - start) },
        'Request completed',
      );
    });

    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'self'"],
          frameSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          // Allow same-origin Socket.IO and Signal Beacon’s embedded glTF geometry buffer.
          connectSrc: ["'self'", 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
        },
      },
    }),
  );
  app.get('/healthz', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  if (realtimeOrigin) {
    app.use(realtimePolling(realtimeOrigin));
  }

  for (const [mount, router] of [
    ['/docs', docs],
    ['/play', play],
  ] as const) {
    app.get(mount, (request, response) => {
      response.redirect(308, `${mount}/${request.originalUrl.slice(mount.length)}`);
    });
    app.use(mount, router);
  }

  const requestError: ErrorRequestHandler = (_error: unknown, _request, response, _next) => {
    logger.error('Page response failed');

    if (response.headersSent) {
      response.destroy();

      return;
    }

    response.status(500).set('Cache-Control', 'no-store').type('text').send('The page could not be served.');
  };

  app.use(site, requestError);

  return app;
}
