import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/apps/web/gateway',
  resolve: { tsconfigPaths: true },
  test: {
    name: 'web-gateway',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts'],
  },
});
