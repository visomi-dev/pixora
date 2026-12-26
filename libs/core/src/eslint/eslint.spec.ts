import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { expect, test } from 'vitest';

import pixora from './index.mjs';

const workspace = resolve('/workspace');
const project = join(workspace, 'apps/web/game');
const config: Linter.Config[] = [
  ...pixora.configs.recommended,
  { files: ['**/*.{ts,tsx,mts,cts}'], languageOptions: { parser } },
];

function verify(path: string, code = '', overrides: Linter.RulesRecord = {}, cwd = project, physicalFilename?: string) {
  const filename = join(cwd, path);
  const options = { filename, physicalFilename };
  const results = new Linter({ cwd }).verify(code, [...config, { rules: overrides }], options);

  expect(results.filter(({ fatal }) => fatal)).toEqual([]);

  return results.map(({ ruleId, messageId }) => [ruleId, messageId]);
}

test.each([
  'src/main.ts',
  'src/main.spec.ts',
  'src/main.test.ts',
  'src/app/game.ts',
  'src/app/game.spec.ts',
  'src/globals.d.ts',
  'src/platform/globals.d.mts',
  'src/app/patrol/ship.ts',
  'test/OutsideTest.ts',
  'tools/src-tools/bad_name.ts',
  'vite.config.mts',
])('allows %s', (file) => {
  expect(verify(file)).toEqual([]);
});

test.each([
  ['src/loader.ts', 'entry'],
  ['src/loader.spec.ts', 'entry'],
  ['src/app/loader.ts', 'composition'],
  ['src/app/loader.spec.ts', 'composition'],
  ['src/platform/clock.ts', 'outsideApp'],
])('reports loose file %s', (file, message) => {
  expect(verify(file)).toEqual([['pixora/no-loose-files', message]]);
});

test('applies entry and composition replacements from a monorepo root', () => {
  const rules = {
    'pixora/no-loose-files': ['error', { entries: ['main', 'motion-check'], composition: 'compose' }],
  } satisfies Linter.RulesRecord;

  expect(verify('apps/web/game/src/motion-check.spec.ts', '', rules, workspace)).toEqual([]);
  expect(verify('apps/web/game/src/app/compose.ts', '', rules, workspace)).toEqual([]);
  expect(verify('apps/web/game/src/app/game.ts', '', rules, workspace)).toEqual([
    ['pixora/no-loose-files', 'composition'],
  ]);
});

test('recognizes Windows physical paths relative to the working directory', () => {
  const physical = join(project, 'src/app/scenes/bad_name.ts').replaceAll('/', '\\');

  expect(verify('virtual.ts', '', {}, workspace, physical)).toEqual([
    ['pixora/no-type-folders', 'typeFolder'],
    ['pixora/file-names', 'case'],
  ]);
});

test('uses the working directory when a caller passes a relative filename', () => {
  expect(verify('virtual.ts', '', {}, project, 'src/boot.ts')).toEqual([['pixora/no-loose-files', 'entry']]);
});

test('checks only the first area folder and supports replacing the list', () => {
  expect(verify('src/app/components/ship.ts')).toEqual([['pixora/no-type-folders', 'typeFolder']]);
  expect(verify('src/app/patrol/components/ship.ts')).toEqual([]);

  const rules = { 'pixora/no-type-folders': ['error', { folders: ['screens'] }] } satisfies Linter.RulesRecord;

  expect(verify('src/app/components/ship.ts', '', rules)).toEqual([]);
  expect(verify('src/app/screens/ship.ts', '', rules)).toEqual([['pixora/no-type-folders', 'typeFolder']]);
});

test('checks paths in all literal import and re-export forms', () => {
  const code = [
    "import '../patrol/hud/gauge';",
    "export { x } from '../patrol/hud/gauge';",
    "export * from '../patrol/hud/gauge';",
    "void import('../patrol/hud/gauge');",
    'void import(`../patrol/hud/gauge`);',
    "type Gauge = import('../patrol/hud/gauge').Gauge;",
    "import GaugeModule = require('../patrol/hud/gauge');",
    "void import('../patrol/hud/../fuel');",
    "import './layers/header';",
    "import '../shared/format-time';",
    "import '@/app/patrol/hud/gauge';",
    'void import(`../patrol/hud/${variable}`);',
  ].join('\n');

  expect(verify('src/app/harbor/banner.ts', code)).toEqual(Array(7).fill(['pixora/area-boundaries', 'private']));
});

test('keeps shared independent and protects shared and area internals from startup and composition', () => {
  expect(verify('src/app/shared/clock.ts', "import '../harbor/hello'; import './internal/format';")).toEqual([
    ['pixora/area-boundaries', 'shared'],
  ]);
  expect(verify('src/app/game.ts', "import './patrol/fuel'; import './patrol/hud/fuel-gauge';")).toEqual([
    ['pixora/area-boundaries', 'private'],
  ]);
  expect(verify('src/main.ts', "import './app/shared/internal/math';")).toEqual([
    ['pixora/area-boundaries', 'private'],
  ]);
  expect(verify('tests/test.ts', "import '../src/app/shared/internal/math';")).toEqual([]);

  const physical = join(project, 'src/main.ts').replaceAll('/', '\\');

  expect(verify('virtual.ts', String.raw`import '.\\app\\shared\\internal\\math';`, {}, project, physical)).toEqual([
    ['pixora/area-boundaries', 'private'],
  ]);
});

test('resolves an implicit directory without mistaking a same-named public file for it', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'pixora-eslint-'));
  const dir = join(cwd, 'src/app/patrol/hud');
  const code = "import '../patrol/hud';";

  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.ts'), '');
    expect(verify('src/app/harbor/banner.ts', code, {}, cwd)).toEqual([['pixora/area-boundaries', 'private']]);
    expect(verify('src/app/shared/ui.ts', "import '../patrol';", {}, cwd)).toEqual([
      ['pixora/area-boundaries', 'shared'],
    ]);
    writeFileSync(`${dir}.ts`, '');
    expect(verify('src/app/harbor/banner.ts', code, {}, cwd)).toEqual([]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('fixes named PixiJS imports and type references while leaving namespace and dynamic forms for review', () => {
  const code = [
    "import { Container } from 'pixi.js';",
    'import type { Graphics } from "pixi.js";',
    "export { Sprite as Art } from 'pixi.js';",
    "type Graphic = import('pixi.js').Graphics;",
    "type Pixi = typeof import('pixi.js');",
    "void import('pixi.js');",
    "export * from 'pixi.js';",
    "import * as pixi from 'pixi.js';",
    "import defaultExport from 'pixi.js';",
    "import 'pixi.js';",
    "import 'pixi.js/unsafe-eval';",
  ];
  const linter = new Linter({ cwd: project });
  const filename = join(project, 'src/main.ts');
  const result = linter.verifyAndFix(code.join('\n'), config, { filename });

  expect(result.output).toBe(code.map((line, i) => (i < 4 ? line.replace('pixi.js', 'pixora') : line)).join('\n'));
  expect(result.messages.map(({ ruleId }) => ruleId)).toEqual(Array(6).fill('pixora/import-from-pixora'));
});

test('accepts dotted suffixes and reports generic names independently of kebab-case', () => {
  expect(verify('src/app/patrol/patrol-hud.mobile.spec.tsx')).toEqual([]);
  expect(verify('src/app/patrol/joystick-input.d.ts')).toEqual([]);
  expect(verify('src/app/patrol/FooBar.ts')).toEqual([['pixora/file-names', 'case']]);
  expect(verify('src/app/patrol/scene.Mobile.test.ts')).toEqual([['pixora/file-names', 'case']]);
  expect(verify('src/app/patrol/helpers.browser.test.ts')).toEqual([['pixora/file-names', 'generic']]);
  expect(verify('src/app/patrol/helpers.ts', '', { 'pixora/file-names': ['error', { genericNames: [] }] })).toEqual([]);
});

test('reports empty Pixora update hooks by binding and traces local class inheritance', () => {
  const code = [
    "import { onUpdate as update, Scene } from 'pixora';",
    "import * as pixora from 'pixora';",
    "import { View3D } from 'pixora/3d';",
    "import { onUpdate } from 'some-library';",
    'update(() => {});',
    "pixora['onUpdate'](function (dt: number) { /* TODO */ });",
    'class Base extends Scene {}',
    'class Patrol extends Base { override onUpdate(_dt: number): void {} }',
    'class CameraView extends View3D { override onUpdate(): void {} }',
    'class Live extends pixora.GameObject { onUpdate() { this.refresh(); } }',
    'class Other { onUpdate() {} }',
    'class Static extends Scene { static onUpdate() {} }',
    'class Cyclic extends Cyclic { onUpdate() {} }',
    'onUpdate(() => {});',
    'update(() => draw());',
    'function shadow(update: (callback: () => void) => void) { update(() => {}); }',
  ].join('\n');

  expect(verify('src/app/patrol/patrol-scene.ts', code)).toEqual(Array(4).fill(['pixora/no-empty-update', 'empty']));
});
