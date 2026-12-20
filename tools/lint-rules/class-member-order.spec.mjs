import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';
import { expect, test } from 'vitest';

const ruleId = 'perfectionist/sort-classes';
const filename = fileURLToPath(new URL('../../libs/pixora/src/index.ts', import.meta.url));
const directories = ['../../', '../../libs/pixora/'];

test.each(directories)('orders TypeScript class members from %s', { timeout: 30_000 }, async (directory) => {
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
  readonly renderEffect = effect(() => this.total.value);
  constructor() {}
  private readonly updateEffect = effect (() => this.total.value);
  readonly label = 'Pixora';
  private count = 0;
  private readonly service = inject(Service);
  readonly step = input(1);
  readonly score = signal(this.service.start);
  readonly total = computed(() => this.score.value + this.step.value);
  readonly render = afterRenderEffect(() => {});
  private static readonly limit = 1;
  private readonly syncEffect = effect(() => this.service.sync());
  protected readonly cacheEffect = effect(() => this.total.value);
  onUpdate() {}
}`;
  const expected = `class Example {
  private static readonly limit = 1;

  private readonly service = inject(Service);

  private count = 0;

  readonly label = 'Pixora';
  readonly step = input(1);
  readonly score = signal(this.service.start);
  readonly total = computed(() => this.score.value + this.step.value);
  readonly render = afterRenderEffect(() => {});

  constructor() {}

  onUpdate() {}

  private readonly updateEffect = effect (() => this.total.value);

  private readonly syncEffect = effect(() => this.service.sync());

  protected readonly cacheEffect = effect(() => this.total.value);

  readonly renderEffect = effect(() => this.total.value);
}`;
  const fixed = linter.verifyAndFix(source, config, { filename });

  expect(fixed.output).toBe(expected);
  expect(fixed.messages).toEqual([]);
});
