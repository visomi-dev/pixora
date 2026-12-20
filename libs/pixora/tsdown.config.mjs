import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { index: 'src/index.ts', '3d': 'src/3d.ts' },
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  tsconfig: 'tsconfig.lib.json',
  outDir: '../../dist/libs/pixora',
  sourcemap: true,
  dts: { sourcemap: true },
  // tsdown externalizes production and peer dependencies from package.json.
  deps: { onlyBundle: [] },
  copy: ['package.json', 'README.md', 'CHANGELOG.md'],
});
