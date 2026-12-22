import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/apps/web/gateway',
  ssr: {
    resolve: { conditions: ['@pixora/source', ...defaultServerConditions] },
    noExternal: ['@pixora/shared-observability', '@pixora/shared-protocol'],
  },
  test: {
    name: 'web-gateway',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts'],
  },
});
