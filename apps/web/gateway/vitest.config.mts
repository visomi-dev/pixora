import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'web-gateway',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts'],
  },
});
