import baseConfig, { moduleBoundaryOptions } from '../../../eslint.config.mjs';
import pixora from '../../../libs/core/src/eslint/index.mjs';

export default [
  ...baseConfig,
  ...pixora.configs.recommended,
  {
    files: ['src/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}'],
    rules: { 'pixora/no-loose-files': ['error', { entries: ['main', 'motion-check'] }] },
  },
  {
    files: ['src/app/game.spec.ts'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          ...moduleBoundaryOptions,
          // This fixture exercises scene lifecycles through the public API.
          allow: [...moduleBoundaryOptions.allow, '^(?:\\.\\./){5}libs/core/test/app-fixture$'],
        },
      ],
    },
  },
];
