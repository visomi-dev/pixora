# Tooling

For a TypeScript game using the Pixora ESLint preset, install ESLint 9 or 10 and the TypeScript parser with `npm install --save-dev eslint typescript-eslint`. The preset requires a Pixora version later than `1.0.0-alpha.1`.

Save this as `eslint.config.js` in a package with `"type": "module"`, or `eslint.config.mjs` in a CommonJS package.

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

Run `npx eslint src` from the game directory. [Configure TypeScript](https://pixora.visomi.dev/docs/guides/eslint/#configure-typescript)
