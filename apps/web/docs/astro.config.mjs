import { cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

import { resolvePorts } from '../../../tools/development/ports.mjs';

import { docsBase } from './tools/markdown.mjs';

const repo = new URL('../../../', import.meta.url);
const base = docsBase(process.env.DOCS_BASE_PATH);

export default defineConfig({
  site: 'https://visomi-dev.github.io',
  base,
  output: 'static',
  trailingSlash: 'always',
  outDir: fileURLToPath(new URL('dist/apps/web/docs/', repo)),
  server: { host: '127.0.0.1', port: resolvePorts().docs },
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: [
        { find: /^pixora$/, replacement: fileURLToPath(new URL('libs/core/src/index.ts', repo)) },
        { find: /^pixora\/3d$/, replacement: fileURLToPath(new URL('libs/core/src/3d.ts', repo)) },
      ],
      dedupe: ['pixi.js'],
    },
  },
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false },
  },
  integrations: [
    {
      name: 'pixora-lantern-harbor',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await cp(new URL('dist/apps/web/lantern-harbor-embedded/', repo), new URL('game/shooter/', dir), {
            recursive: true,
          });
        },
      },
    },
  ],
});
