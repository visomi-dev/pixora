---
title: ESLint preset
description: Check game structure and Pixora imports with the recommended ESLint rules.
order: 4
---

The preset checks project structure, file names, imports, and empty update hooks from the [Style guide](../style-guide/).

Requires a Pixora version later than `1.0.0-alpha.1`.

## Install

In a game that already has Pixora and PixiJS, add ESLint 9 or 10 as a dev dependency.

```sh
npm install --save-dev eslint
```

## Configure JavaScript

Save this as `eslint.config.js` in a package with `"type": "module"`. For a CommonJS package, use `eslint.config.mjs`.

```js
import pixora from 'pixora/eslint';

export default [...pixora.configs.recommended];
```

Run `npx eslint src` from the game directory.

## Configure TypeScript

Install the parser with `npm install --save-dev typescript-eslint` in your TypeScript project. Use the same config filename.

```js
import pixora from 'pixora/eslint';
import tseslint from 'typescript-eslint';

export default [
  ...pixora.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    languageOptions: { parser: tseslint.parser },
  },
];
```

## Rules

- `no-loose-files` keeps startup and composition predictable. [Group files by game area](../style-guide/#group-files-by-game-area)
- `no-type-folders` keeps code for a feature together. [Group files by game area](../style-guide/#group-files-by-game-area)
- `area-boundaries` keeps subfolders private and shared code independent. [Import from area roots](../style-guide/#import-from-area-roots)
- `import-from-pixora` gives Pixora and PixiJS names a common import path. [Import from Pixora](../style-guide/#import-from-pixora)
- `file-names` makes files predictable and easy to find. [Naming](../style-guide/#naming)
- `no-empty-update` avoids requesting a draw every tick for an empty hook. [Skip empty update hooks](../style-guide/#skip-empty-update-hooks)

Each rule uses error severity.

## Customize

Add an override after the preset. This example allows two HTML entries and turns off the empty update check for one game in a monorepo. Keep the parser override too if you use TypeScript.

```js
import pixora from 'pixora/eslint';

export default [
  ...pixora.configs.recommended,
  {
    files: ['apps/web/my-game/src/**/*.{js,ts}'],
    rules: {
      'pixora/no-loose-files': ['error', { entries: ['main', 'motion-check'] }],
      'pixora/no-empty-update': 'off',
    },
  },
];
```

For a config in the game directory, use `src/**/*.{js,ts}` instead. Structure checks look for the first `src` segment relative to ESLint’s working directory. You can set `composition` to replace the default `game` filename. The `folders` option replaces the type-folder list, and `genericNames` replaces the generic filename list.

## Limits

Area checks resolve literal relative imports, including export-from, dynamic imports, and TypeScript import types. Aliases, package imports, computed paths, and cross-project paths are outside that check. The empty update rule recognizes inline callbacks and class inheritance it can trace in the current file. Use the style guide in review for choices such as whether a folder names a game area or whether shared code has several callers.
