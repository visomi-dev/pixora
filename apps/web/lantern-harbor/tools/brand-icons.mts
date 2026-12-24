import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

import type { Plugin } from 'vite';

const source = new URL('../../../../assets/brand/', import.meta.url);
const types: Record<string, string> = { '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const icons = [
  'favicon.ico',
  'favicon.svg',
  'favicon-dark.svg',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
];

/** Serves the shared icons at stable `brand/` paths, so the static 404 page and web manifest can name them. */
export function brandIcons(): Plugin {
  return {
    name: 'pixora-brand-icons',
    configureServer({ config, middlewares }) {
      middlewares.use(`${config.base}brand`, (request, response, next) => {
        const icon = basename(request.url ?? '');

        if (!icons.includes(icon)) {
          next();

          return;
        }

        readFile(new URL(icon, source)).then(
          (body) => response.setHeader('Content-Type', types[extname(icon)]).end(body),
          next,
        );
      });
    },
    async generateBundle() {
      for (const icon of icons) {
        const body = await readFile(new URL(icon, source));

        this.emitFile({ type: 'asset', fileName: `brand/${icon}`, source: body });
      }
    },
  };
}
