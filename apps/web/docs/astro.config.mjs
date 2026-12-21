import { cp } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { defaultClientConditions, defaultServerConditions } from 'vite';

import { resolvePorts } from '../../../tools/development/ports.mjs';

import { highlightStyles } from './tools/highlight-styles.mjs';
import { docsBase } from './tools/markdown.mjs';

const repo = new URL('../../../', import.meta.url);
const base = docsBase(process.env.DOCS_BASE_PATH);
const pixiCsp = import.meta.resolve('pixi.js/unsafe-eval');

export default defineConfig({
  site: 'https://pixora.visomi.dev',
  base,
  output: 'static',
  trailingSlash: 'always',
  outDir: fileURLToPath(new URL('dist/apps/web/docs/', repo)),
  build: { inlineStylesheets: 'never' },
  server: { host: '127.0.0.1', port: resolvePorts().docs },
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    build: { assetsInlineLimit: 0 },
    resolve: {
      alias: [
        {
          find: '@pixora/shared-protocol',
          replacement: fileURLToPath(new URL('libs/shared/protocol/src/index.ts', repo)),
        },
        {
          find: '#pixi-uniforms',
          replacement: fileURLToPath(new URL('uniforms/uniformSyncFunctions.mjs', pixiCsp)),
        },
        {
          find: '#pixi-ubo',
          replacement: fileURLToPath(new URL('ubo/uboSyncFunctions.mjs', pixiCsp)),
        },
      ],
      conditions: ['@pixora/source', ...defaultClientConditions],
      dedupe: ['pixi.js'],
    },
    ssr: {
      resolve: { conditions: ['@pixora/source', ...defaultServerConditions] },
      noExternal: ['pixora'],
    },
  },
  markdown: {
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: false,
    },
  },
  integrations: [
    highlightStyles,
    {
      name: 'pixora-lantern-harbor',
      hooks: {
        'astro:build:done': async ({ dir }) => {
          await cp(new URL('dist/apps/web/lantern-harbor-embedded/', repo), new URL('game/shooter/', dir), {
            recursive: true,
            filter: (source) => basename(source) !== '404.html',
          });
        },
      },
    },
  ],
});
