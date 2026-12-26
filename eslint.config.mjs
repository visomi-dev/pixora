import { resolve } from 'node:path';

import { configs as nxConfigs } from '@nx/eslint-plugin';
import stylistic from '@stylistic/eslint-plugin';
import * as tsParser from '@typescript-eslint/parser';
import * as astroParser from 'astro-eslint-parser';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import { importX } from 'eslint-plugin-import-x';
import perfectionist from 'eslint-plugin-perfectionist';
import eslintPluginUnicorn from 'eslint-plugin-unicorn';
import globals from 'globals';

import maxLogicalNesting from './tools/lint-rules/max-logical-nesting.mjs';
import requirePublicJsdoc from './tools/lint-rules/require-public-jsdoc.mjs';
import { scriptFiles, scriptLintConfig } from './tools/lint-rules/script-config.mjs';
import templateSiblingNewlines from './tools/lint-rules/template-sibling-newlines.mjs';

const workspacePlugin = {
  rules: {
    'max-logical-nesting': maxLogicalNesting,
    'require-public-jsdoc': requirePublicJsdoc,
    'template-sibling-newlines': templateSiblingNewlines,
  },
};

const functionOrClassDeclaration = {
  selector:
    ':matches(FunctionDeclaration, ClassDeclaration, ExportNamedDeclaration[declaration.type=/^(FunctionDeclaration|ClassDeclaration)$/], ExportDefaultDeclaration[declaration.type=/^(FunctionDeclaration|ClassDeclaration)$/])',
};
const awaitedStatement = { selector: 'ExpressionStatement[expression.type="AwaitExpression"]' };

const propertyVisibility = ['private', 'protected', 'public'];

export const statementPadding = [
  'error',
  { blankLine: 'always', prev: ['const', 'let', 'var'], next: '*' },
  { blankLine: 'any', prev: ['const', 'let', 'var'], next: ['const', 'let', 'var'] },
  // Separate the import block from code without splitting imports or their attached comments.
  { blankLine: 'always', prev: 'import', next: '*' },
  { blankLine: 'any', prev: 'import', next: 'import' },
  { blankLine: 'always', prev: 'export', next: 'expression' },
  { blankLine: 'always', prev: '*', next: functionOrClassDeclaration },
  { blankLine: 'always', prev: '*', next: awaitedStatement },
  { blankLine: 'always', prev: awaitedStatement, next: '*' },
  { blankLine: 'always', prev: '*', next: ['return', 'throw'] },
  { blankLine: 'always', prev: '*', next: 'if' },
  { blankLine: 'always', prev: 'if', next: '*' },
  { blankLine: 'always', prev: '*', next: 'try' },
];

export const moduleBoundaryOptions = {
  enforceBuildableLibDependency: true,
  allow: ['^(?:\\.\\./)+assets/brand/'],
  depConstraints: [
    { sourceTag: 'scope:shared', onlyDependOnLibsWithTags: ['scope:shared'] },
    { sourceTag: 'scope:web-backend', onlyDependOnLibsWithTags: ['scope:shared'] },
    { sourceTag: 'scope:web-frontend', onlyDependOnLibsWithTags: ['scope:web-frontend', 'scope:shared'] },
    { sourceTag: 'type:util', onlyDependOnLibsWithTags: ['type:util'] },
  ],
};

export default [
  ...nxConfigs['flat/base'],
  ...nxConfigs['flat/typescript'],
  ...nxConfigs['flat/javascript'],
  eslintConfigPrettier,
  {
    files: ['**/*.{html,astro}'],
    languageOptions: { parser: astroParser, parserOptions: { parser: tsParser } },
    plugins: { workspace: workspacePlugin },
    rules: { 'workspace/template-sibling-newlines': 'error' },
  },
  {
    ...importX.flatConfigs.recommended,
    files: scriptFiles,
  },
  {
    ...importX.flatConfigs.typescript,
    files: scriptFiles,
  },
  {
    ignores: [
      '**/dist',
      '**/test-output/playwright',
      '**/tmp',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
      '**/node_modules',
      '**/.astro/**',
      '**/.generated/**',
    ],
  },
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    rules: { '@nx/enforce-module-boundaries': ['error', moduleBoundaryOptions] },
  },
  {
    files: scriptFiles,
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.builtin,
    },
    plugins: {
      unicorn: eslintPluginUnicorn,
      perfectionist,
      '@stylistic': stylistic,
      workspace: workspacePlugin,
    },
    rules: {
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@stylistic/lines-between-class-members': 'off',
      'perfectionist/sort-classes': [
        'error',
        {
          // Group properties by visibility, then role; initialization dependencies still take precedence.
          type: 'unsorted',
          // Keep fields compact within groups and separate behavioral members.
          newlinesBetween: 1,
          newlinesInside: 0,
          newlinesBetweenOverloadSignatures: 0,
          groups: [
            'index-signature',
            ...propertyVisibility.map((visibility) => `${visibility}-static-property`),
            { group: 'static-block', newlinesInside: 1 },
            ...propertyVisibility.flatMap((visibility) => [
              `${visibility}-readonly-property`,
              `${visibility}-property`,
            ]),
            'constructor',
            {
              group: ['public-get-method', 'public-set-method', 'public-method', 'public-function-property'],
              newlinesInside: 1,
            },
            {
              group: [
                'protected-get-method',
                'protected-set-method',
                'protected-method',
                'protected-function-property',
              ],
              newlinesInside: 1,
            },
            {
              group: ['private-get-method', 'private-set-method', 'private-method', 'private-function-property'],
              newlinesInside: 1,
            },
            'unknown',
            ...propertyVisibility.map((visibility) => ({ group: `${visibility}-effects`, newlinesInside: 1 })),
          ],
          customGroups: propertyVisibility.flatMap((visibility) => [
            {
              groupName: `${visibility}-static-property`,
              selector: 'property',
              modifiers: [visibility, 'static'],
            },
            {
              groupName: `${visibility}-effects`,
              selector: 'property',
              modifiers: [visibility],
              elementValuePattern: '^effect\\s*\\(',
            },
          ]),
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          args: 'all',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'off',
      'import-x/order': ['error', { 'newlines-between': 'always' }],
      'import-x/no-named-as-default': 'off',
      'import-x/no-duplicates': 'error',
      'import-x/no-unresolved': 'off',
      'import-x/extensions': [
        'error',
        'never',
        {
          checkTypeImports: true,
          ignorePackages: true,
          pattern: {
            json: 'always',
            css: 'always',
            astro: 'always',
            mjs: 'always',
            cjs: 'always',
            mts: 'always',
            cts: 'always',
          },
          fix: true,
        },
      ],
      'unicorn/filename-case': [
        'error',
        {
          case: 'kebabCase',
        },
      ],
      'unicorn/no-null': 'off',
      curly: ['error', 'all'],
      'no-nested-ternary': 'error',
      'no-else-return': ['error', { allowElseIf: false }],
      'no-lonely-if': 'error',
      'object-shorthand': 'error',
      eqeqeq: ['error', 'smart'],
      'no-useless-return': 'error',
      'unicorn/no-negated-condition': 'error',
      'max-depth': ['error', 3],
      'unicorn/no-negated-array-predicate': 'error',
      'unicorn/no-unreadable-array-destructuring': 'error',
      'unicorn/prefer-else-if': 'error',
      'unicorn/prefer-string-replace-all': 'error',
      'unicorn/prefer-spread': 'error',
      'unicorn/prefer-at': 'error',
      'no-implicit-coercion': 'error',
      'prefer-arrow-callback': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/method-signature-style': 'error',
      '@typescript-eslint/array-type': 'error',
      '@typescript-eslint/consistent-indexed-object-style': 'error',
      'unicorn/prefer-early-return': 'error',
      complexity: ['error', 15],
      'max-params': ['error', 5],
      'prefer-template': 'error',
      'unicorn/consistent-function-scoping': 'error',
      '@typescript-eslint/no-shadow': 'error',
      'workspace/max-logical-nesting': 'error',
      '@stylistic/max-len': [
        'error',
        {
          code: 120,
          tabWidth: 2,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
          ignoreRegExpLiterals: true,
        },
      ],
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            ':matches(ImportDeclaration, ExportNamedDeclaration, ExportAllDeclaration, ImportExpression)[source.value=/^\\..*\\.[jt]sx?$/]',
          message: 'Omit JavaScript and TypeScript file extensions from relative module imports and exports.',
        },
        {
          selector:
            'AwaitExpression:not(VariableDeclarator > AwaitExpression.init):not(ExpressionStatement > AwaitExpression.expression)',
          message: 'Assign the awaited result to a variable before using it in another expression.',
        },
      ],
      'padding-line-between-statements': 'off',
      '@stylistic/padding-line-between-statements': statementPadding,
    },
  },
  ...scriptLintConfig(import.meta.dirname),
  {
    basePath: import.meta.dirname,
    files: ['libs/core/src/**/*.ts'],
    ignores: ['**/*.spec.ts', '**/*.test.ts'],
    rules: {
      'workspace/require-public-jsdoc': [
        'error',
        ['libs/core/src/index.ts', 'libs/core/src/3d.ts', 'libs/core/src/sound.ts'].map((path) =>
          resolve(import.meta.dirname, path),
        ),
      ],
    },
  },
  {
    basePath: import.meta.dirname,
    files: ['apps/**/*.{astro,js,jsx,cjs,mjs,ts,tsx,cts,mts}'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'pixi.js', message: 'Import from pixora.' }] }],
    },
  },
  {
    basePath: import.meta.dirname,
    files: [
      'libs/core/src/**/*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}',
      'libs/shared/protocol/src/**/*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}',
    ],
    // The ESLint entry uses Node to resolve directory imports and is built separately from the runtime.
    ignores: ['**/*.spec.*', '**/*.test.*', 'libs/core/src/eslint/paths.mjs'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['/node:*'],
              message: 'Core and shared protocol code runs in the browser and cannot import Node.js built-ins.',
            },
            {
              group: ['/astro', '/astro/*', '/astro:*'],
              message: 'Core and shared protocol code runs in the browser and cannot depend on Astro.',
            },
          ],
        },
      ],
    },
  },
];
