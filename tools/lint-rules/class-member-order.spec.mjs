import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';
import { expect, test } from 'vitest';

const ruleId = 'perfectionist/sort-classes';
const filename = fileURLToPath(new URL('../../libs/pixora/src/index.ts', import.meta.url));

test.each(['../../', '../../libs/pixora/'])('orders TypeScript class members from %s', async (directory) => {
  const cwd = fileURLToPath(new URL(directory, import.meta.url));
  const resolved = await new ESLint({ cwd }).calculateConfigForFile(filename);

  const linter = new Linter({ cwd });
  const config = {
    files: ['**/*.ts'],
    languageOptions: {
      ...resolved.languageOptions,
      parserOptions: { ...resolved.languageOptions.parserOptions, projectService: false },
    },
    plugins: resolved.plugins,
    rules: { [ruleId]: resolved.rules[ruleId] },
  };
  const source = `class Example {
  constructor() {}
  readonly label = 'Pixora';
  private count = 0;
  private static readonly limit = 1;
}`;
  const expected = `class Example {
  private static readonly limit = 1;

  private count = 0;

  readonly label = 'Pixora';

  constructor() {}
}`;
  const fixed = linter.verifyAndFix(source, config, { filename });

  expect(fixed.output).toBe(expected);
  expect(fixed.messages).toEqual([]);
});
