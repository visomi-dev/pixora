import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

import type { Plugin } from 'vite';

const source = new URL('../../../../assets/brand/', import.meta.url);
const types: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const files = [
  'favicon.ico',
  'favicon.svg',
  'favicon-dark.svg',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'logotype.svg',
];

/** Serves the shared brand files at stable `brand/` paths, so the static 404 page and web manifest can name them. */
export function brandFiles(): Plugin {
  return {
    name: 'pixora-brand-files',
    configureServer({ config, middlewares }) {
      middlewares.use(`${config.base}brand`, (request, response, next) => {
        const file = basename(request.url ?? '');

        if (!files.includes(file)) {
          next();

          return;
        }

        readFile(new URL(file, source)).then(
          (body) => response.setHeader('Content-Type', types[extname(file)]).end(body),
          next,
        );
      });
    },
    async generateBundle() {
      for (const file of files) {
        const body = await readFile(new URL(file, source));

        this.emitFile({ type: 'asset', fileName: `brand/${file}`, source: body });
      }
    },
  };
}
