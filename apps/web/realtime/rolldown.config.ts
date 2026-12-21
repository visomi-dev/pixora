import { defineConfig } from 'rolldown';

import packageJson from './package.json' with { type: 'json' };

export default defineConfig({
  input: { main: 'src/main.ts' },
  platform: 'node',
  tsconfig: 'tsconfig.app.json',
  external: Object.keys(packageJson.dependencies),
  plugins: [
    {
      name: 'runtime-manifest',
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
    dir: '../../../dist/apps/web/realtime',
    cleanDir: true,
    format: 'es',
    sourcemap: true,
  },
});
