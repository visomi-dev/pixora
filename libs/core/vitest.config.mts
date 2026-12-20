import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'core',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts'],
  },
});
