import { access } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { Router, static as serveStatic, type NextFunction } from 'express';

import { notFound } from './page-errors';

export async function loadSite(directory: string): Promise<Router> {
  const entry = pathToFileURL(join(directory, 'server', 'entry.mjs'));
  const site: unknown = await import(entry.href);

  if (!site || typeof site !== 'object' || !('handler' in site) || typeof site.handler !== 'function') {
    throw new Error('Invalid Astro site entry');
  }

  const render = site.handler as (
    request: IncomingMessage,
    response: ServerResponse,
    next: NextFunction,
    locals: undefined,
    options: { renderNotFound: true },
  ) => void | Promise<void>;
  const router = Router();

  router.use(staticFiles(join(directory, 'client'), { index: false, redirect: false }));
  // Keep Astro's localized 404 while delegating failures to the gateway.
  router.use((request, response, next) => render(request, response, next, undefined, { renderNotFound: true }));

  return router;
}

export async function loadStaticApp(directory: string): Promise<Router> {
  await access(join(directory, 'index.html'));

  const missing = await notFound(directory);
  const router = Router({ caseSensitive: true });

  router.use(staticFiles(directory), missing);

  return router;
}

function staticFiles(directory: string, options?: { index: false; redirect: false }) {
  return serveStatic(directory, {
    ...options,
    cacheControl: false,
    setHeaders(response, path) {
      const folder = basename(dirname(path));
      const file = basename(path);
      // Astro and Vite emit content hashes in their generated asset directories.
      const hashed = /[.-][\w-]{8}\.[\da-z]+$/i.test(file);
      const generated = folder === '_astro' || folder === 'assets';

      if (hashed && generated && !file.endsWith('.html')) {
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }

      if (file === 'llms.txt' || file === 'llms-full.txt') {
        response.setHeader('Content-Type', 'text/plain; charset=utf-8');
      }
    },
  });
}
