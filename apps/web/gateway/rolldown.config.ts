import { defineConfig } from 'rolldown';

import packageJson from './package.json' with { type: 'json' };

// Keep Node packages available to their own runtime loaders.
export default defineConfig({
  input: { main: 'src/main.ts' },
  platform: 'node',
  external: ['@nx/js/ready-signal', ...Object.keys(packageJson.dependencies)],
  output: {
    dir: '../../../dist/apps/web/gateway',
    cleanDir: true,
    format: 'es',
    entryFileNames: '[name].mjs',
    sourcemap: true,
  },
});
