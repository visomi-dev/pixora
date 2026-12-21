import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/core',
  test: {
    name: 'core',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts'],
  },
});
