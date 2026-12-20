import baseConfig, { moduleBoundaryOptions } from '../../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    files: ['test/scenes.spec.ts'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          ...moduleBoundaryOptions,
          // This fixture exercises scene lifecycles through the public API.
          allow: [...moduleBoundaryOptions.allow, '^(?:\\.\\./){4}libs/core/test/app-fixture$'],
        },
      ],
    },
  },
];
