import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';
import { defaultClientConditions, defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

import { resolvePorts } from '../../../tools/development/ports.mjs';

import { brandFiles } from './tools/brand-files.mjs';

const embedded = process.env['LANTERN_HARBOR_BUILD_EMBEDDED'] === '1';

export default defineConfig({
  root: import.meta.dirname,
  base: process.env['LANTERN_HARBOR_BASE_PATH'] ?? '/play/',
  input: embedded ? 'index.html' : ['index.html', 'motion-check.html'],
  // Vite stores process locks in cacheDir. Both builds can run in parallel with separate caches and outputs.
  cacheDir: embedded
    ? '../../../node_modules/.vite/apps/web/lantern-harbor-embedded'
    : '../../../node_modules/.vite/apps/web/lantern-harbor',
  plugins: [nxReadySignal(), brandFiles()],
  server: { host: '127.0.0.1', port: resolvePorts()['lantern-harbor'], strictPort: true },
  resolve: {
    conditions: ['@pixora/source', ...defaultClientConditions],
    dedupe: ['pixi.js'],
  },
  ssr: {
    resolve: { conditions: ['@pixora/source', ...defaultServerConditions] },
    noExternal: ['pixora'],
  },
  build: {
    outDir: '../../../dist/apps/web/lantern-harbor',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    sourcemap: 'hidden',
  },
  test: {
    name: 'web-lantern-harbor',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
