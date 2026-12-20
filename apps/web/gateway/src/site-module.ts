import { access } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { Router, static as serveStatic } from 'express';

import { notFound } from './page-errors';

export async function loadSite(directory: string): Promise<Router> {
  await access(join(directory, 'index.html'));

  const missing = await notFound(directory);
  const router = Router({ caseSensitive: true });

  router.use(
    serveStatic(directory, {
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
    }),
    missing,
  );

  return router;
}
