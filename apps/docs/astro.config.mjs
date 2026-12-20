import { cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

import { docsBase } from './tools/markdown.mjs';

const repo = new URL('../../', import.meta.url);
const base = docsBase(process.env.DOCS_BASE_PATH);

export default defineConfig({
  site: 'https://visomi-dev.github.io',
  base,
  output: 'static',
  trailingSlash: 'always',
  outDir: fileURLToPath(new URL('dist/apps/docs/', repo)),
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: [
        { find: /^pixora$/, replacement: fileURLToPath(new URL('libs/pixora/src/index.ts', repo)) },
        { find: /^pixora\/3d$/, replacement: fileURLToPath(new URL('libs/pixora/src/3d.ts', repo)) },
      ],
      dedupe: ['pixi.js'],
    },
  },
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false },
  },
  integrations: [
    {
      name: 'pixora-example-shooter',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await cp(new URL('dist/apps/example-shooter/', repo), new URL('game/shooter/', dir), { recursive: true });
        },
      },
    },
  ],
});
