import { defineConfig } from 'rolldown';

import packageJson from './package.json' with { type: 'json' };

const bundled = new Set(['@pixora/shared-observability', '@pixora/shared-protocol']);
const dependencies = Object.keys(packageJson.dependencies).filter((name) => !bundled.has(name));

export default defineConfig({
  input: { main: 'src/main.ts' },
  platform: 'node',
  tsconfig: 'tsconfig.app.json',
  resolve: { conditionNames: ['@pixora/source'] },
  // Keep Node packages available to their own runtime loaders.
  external: (id) =>
    id === '@nx/js/ready-signal' || dependencies.some((name) => id === name || id.startsWith(`${name}/`)),
  plugins: [
    {
      name: 'gateway-runtime-manifest',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'package.json',
          source: `${JSON.stringify({ ...packageJson, main: './main.js' }, null, 2)}\n`,
        });
      },
    },
  ],
  output: {
    dir: '../../../dist/apps/web/gateway',
    cleanDir: true,
    format: 'es',
    entryFileNames: '[name].js',
    sourcemap: true,
  },
});
