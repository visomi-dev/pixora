import type { Tracing } from '@pixora/shared-observability';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';

import { observeRequests, route } from './request-observability';
import { loadSite, loadStaticApp } from './site-module';

export type GatewayOptions = {
  logger: Logger;
  tracing?: Tracing;
  siteDirectory: string;
  docsDirectory: string;
  playDirectory: string;
};

export async function createGatewayApp({
  logger,
  tracing,
  siteDirectory,
  docsDirectory,
  playDirectory,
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
  app.use(observeRequests(logger, tracing));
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
          manifestSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
        },
      },
    }),
  );
  app.use((request, response, next) => {
    let path: string;

    try {
      path = decodeURIComponent(request.path);
    } catch {
      next();

      return;
    }

    // Express static serving decodes filenames before opening them.
    if (/\.map(?:\/|$)/i.test(path)) {
      response.sendStatus(404);

      return;
    }

    if (path === '/play/motion-check.html') {
      response.set('Permissions-Policy', 'accelerometer=(self), gyroscope=(self)');
    }

    next();
  });
  app.get('/healthz', route('/healthz'), (_request, response) => {
    response.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });

  for (const [mount, router] of [
    ['/docs', docs],
    ['/play', play],
  ] as const) {
    app.get(mount, route(mount), (request, response) => {
      response.redirect(308, `${mount}/${request.originalUrl.slice(mount.length)}`);
    });
    app.use(mount, route(`${mount}/{*path}`), router);
  }

  const requestError: ErrorRequestHandler = (_error: unknown, _request, response, _next) => {
    if (response.destroyed || response.writableEnded) {
      return;
    }

    logger.error('site_request_failed');

    if (response.headersSent) {
      response.destroy();

      return;
    }

    response.status(500).set('Cache-Control', 'no-store').type('text').send('The page could not be served.');
  };

  app.use(route('/{*path}'), site, requestError);

  return app;
}
