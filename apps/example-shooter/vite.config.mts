import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    alias: [
      {
        find: /^pixora$/,
        replacement: fileURLToPath(new URL('../../libs/pixora/src/index.ts', import.meta.url)),
      },
    ],
    dedupe: ['pixi.js'],
  },
  build: {
    outDir: '../../dist/apps/example-shooter',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
});
