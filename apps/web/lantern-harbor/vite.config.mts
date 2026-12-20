import { fileURLToPath } from 'node:url';

import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { defineConfig } from 'vitest/config';

import { resolvePorts } from '../../../tools/development/ports.mjs';

export default defineConfig({
  root: import.meta.dirname,
  base: process.env['LANTERN_HARBOR_BASE_PATH'] ?? '/play/',
  cacheDir: '../../../node_modules/.vite/apps/web/lantern-harbor',
  plugins: [nxReadySignal()],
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
