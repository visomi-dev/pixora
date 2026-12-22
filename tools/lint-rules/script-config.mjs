export const scriptFiles = [
  '**/*.ts',
  '**/*.tsx',
  '**/*.cts',
  '**/*.mts',
  '**/*.js',
  '**/*.jsx',
  '**/*.cjs',
  '**/*.mjs',
];

export function scriptLintConfig(tsconfigRootDir) {
  return [
    {
      files: scriptFiles,
      ignores: ['**/*.spec.*', '**/*.test.*'],
      rules: { 'max-nested-callbacks': ['error', 3] },
    },
    {
      files: ['**/*.{ts,tsx,cts,mts}'],
      languageOptions: {
        parserOptions: {
          tsconfigRootDir,
          // Keep the project service enabled for standalone entry points with no owning TSConfig.
          projectService: {
            allowDefaultProject: ['.railway/railway.ts', 'vitest.config.mts'],
            defaultProject: 'tsconfig.base.json',
          },
        },
      },
      rules: {
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/only-throw-error': 'error',
        '@typescript-eslint/no-deprecated': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
        '@typescript-eslint/prefer-nullish-coalescing': 'error',
        '@typescript-eslint/prefer-optional-chain': 'error',
        '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      },
    },
  ];
}
