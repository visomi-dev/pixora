import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { index: 'src/index.ts', '3d': 'src/3d.ts', sound: 'src/sound.ts', eslint: 'src/eslint/index.mjs' },
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  tsconfig: 'tsconfig.lib.json',
  outDir: '../../dist/libs/core',
  sourcemap: true,
  dts: { sourcemap: true },
  // tsdown externalizes production and peer dependencies from package.json.
  deps: { onlyBundle: [], neverBundle: ['node:fs', 'node:path'] },
  copy: ['package.json', 'README.md', 'CHANGELOG.md', 'skills'],
  hooks: {
    'build:done': async ({ options }) => {
      const manifestPath = join(options.outDir, 'package.json');
      const manifestJson = await readFile(manifestPath, 'utf8');
      const manifest = JSON.parse(manifestJson);

      for (const entry of Object.values(manifest.exports)) {
        delete entry['@pixora/source'];
      }

      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    },
  },
});
