import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'pixora',
    environment: 'node',
    watch: false,
    include: ['src/**/*.spec.ts', '../../tools/lint-rules/*.spec.mjs'],
  },
});
