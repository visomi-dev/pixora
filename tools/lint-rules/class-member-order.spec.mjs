import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { ESLint, Linter } from 'eslint';

const ruleId = 'perfectionist/sort-classes';
const filename = fileURLToPath(new URL('../../libs/core/src/index.ts', import.meta.url));
const directories = ['../../', '../../libs/core/'];

for (const directory of directories) {
  test(`orders TypeScript class members from ${directory}`, { timeout: 30_000 }, async () => {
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

    assert.equal(fixed.output, expected);
    assert.deepEqual(fixed.messages, []);
  });
}
