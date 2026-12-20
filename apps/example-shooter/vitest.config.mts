import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    alias: [
      { find: /^pixora$/, replacement: fileURLToPath(new URL('../../libs/pixora/src/index.ts', import.meta.url)) },
    ],
    dedupe: ['pixi.js'],
  },
  test: {
    name: 'example-shooter',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
