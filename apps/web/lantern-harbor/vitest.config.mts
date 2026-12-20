import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: [
      { find: /^pixora$/, replacement: fileURLToPath(new URL('../../../libs/core/src/index.ts', import.meta.url)) },
    ],
    dedupe: ['pixi.js'],
  },
  test: {
    name: 'web-lantern-harbor',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
