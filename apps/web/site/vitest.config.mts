import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'web-site',
    environment: 'node',
    watch: false,
    include: ['test/**/*.spec.ts'],
  },
});
