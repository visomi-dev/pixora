import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

import { resolvePorts } from '../../../tools/development/ports.mjs';

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  server: { host: '127.0.0.1', port: resolvePorts()['lantern-harbor'], strictPort: true },
  resolve: {
    alias: [
      {
        find: /^pixora$/,
        replacement: fileURLToPath(new URL('../../../libs/core/src/index.ts', import.meta.url)),
      },
    ],
    dedupe: ['pixi.js'],
  },
  build: {
    outDir: '../../../dist/apps/web/lantern-harbor',
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
  test: {
    name: 'web-lantern-harbor',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
