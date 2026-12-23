import { defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  ssr: {
    resolve: { conditions: ['@pixora/source', ...defaultServerConditions] },
    noExternal: ['pixora'],
  },
  test: {
    name: 'web-site',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
