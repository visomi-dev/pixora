import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createProgram,
  isExportDeclaration,
  isImportDeclaration,
  isStringLiteral,
  ModuleKind,
  ModuleResolutionKind,
  preProcessFile,
  SymbolFlags,
} from 'typescript';
import { expect, test } from 'vitest';

const dist = new URL('../../../dist/libs/core/', import.meta.url);
const sourceManifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('exports built JavaScript and declarations from the published manifest', () => {
  const manifest = JSON.parse(readFileSync(new URL('package.json', dist), 'utf8'));

  expect(manifest.version).toBe(sourceManifest.version);
  expect(manifest.peerDependencies['pixi.js']).toBe(sourceManifest.peerDependencies['pixi.js']);
  expect(manifest.peerDependencies['@pixi/sound']).toBe('^6.2.0');
  expect(manifest.peerDependenciesMeta['@pixi/sound']).toEqual({ optional: true });
  expect(manifest.peerDependencies.eslint).toBe('^9.0.0 || ^10.0.0');
  expect(manifest.peerDependenciesMeta.eslint).toEqual({ optional: true });
  expect(sourceManifest.exports['./eslint']['@pixora/source']).toBe('./src/eslint/index.mjs');
  expect(manifest.sideEffects).toContain('./sound.js');
  expect(sourceManifest.sideEffects).toContain('./src/sound.ts');
  expect(manifest.exports).toEqual({
    '.': { types: './index.d.ts', import: './index.js' },
    './3d': { types: './3d.d.ts', import: './3d.js' },
    './sound': { types: './sound.d.ts', import: './sound.js' },
    './eslint': { types: './eslint.d.ts', import: './eslint.js' },
  });
});

test('declares the built version export as a string', () => {
  const declaration = fileURLToPath(new URL('index.d.ts', dist));
  const program = createProgram([declaration], {
    moduleResolution: ModuleResolutionKind.Bundler,
    noLib: true,
    types: [],
  });
  const entry = program.getSourceFile(declaration);
  const checker = program.getTypeChecker();
  const module = entry && checker.getSymbolAtLocation(entry);
  const version = module && checker.getExportsOfModule(module).find((symbol) => symbol.name === 'version');

  expect(version && checker.typeToString(checker.getTypeOfSymbol(version))).toBe('string');
});

test('ships the portable Pixora skill and its references', () => {
  const folder = 'skills/pixora';
  const source = fileURLToPath(new URL(`../${folder}/`, import.meta.url));
  const built = fileURLToPath(new URL(`${folder}/`, dist));
  const manifest = JSON.parse(readFileSync(new URL('package.json', dist), 'utf8'));

  expect(manifest.files).toContain(folder);

  const skill = readFileSync(join(built, 'SKILL.md'), 'utf8');

  // Limit the metadata to two portable, unquoted YAML string fields.
  expect(skill).toMatch(/^---\r?\nname: pixora\r?\ndescription: [A-Za-z][A-Za-z0-9 ,.'-]{0,1023}\r?\n---\r?\n/);

  const files = readdirSync(source, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());

  for (const entry of files) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(source, path);

    expect(readFileSync(join(built, name), 'utf8'), name).toBe(readFileSync(path, 'utf8'));
  }
});

test('Pixora public export names do not collide with PixiJS values or types', () => {
  const index = fileURLToPath(new URL('index.ts', import.meta.url));
  const threeD = fileURLToPath(new URL('3d.ts', import.meta.url));
  const sound = fileURLToPath(new URL('sound.ts', import.meta.url));
  const program = createProgram([index, threeD, sound], {
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    resolveJsonModule: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  const coreEntry = program.getSourceFile(index)!;
  const pixiExport = coreEntry.statements
    .filter(isExportDeclaration)
    .find(
      (statement) =>
        !statement.exportClause &&
        statement.moduleSpecifier &&
        isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === 'pixi.js',
    );

  expect(pixiExport, 'The public entry must re-export pixi.js').toBeDefined();

  const pixi = checker.getSymbolAtLocation(pixiExport!.moduleSpecifier!)!;
  const pixiNames = new Set(checker.getExportsOfModule(pixi).map((symbol) => symbol.name));
  const core = checker.getSymbolAtLocation(coreEntry)!;
  // The core symbol table holds the explicit exports before the checker expands the export star.
  const coreExports = [...core.exports!.values()].filter((symbol) => !(symbol.flags & SymbolFlags.ExportStar));
  const exportsOf = (file: string) =>
    checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(file)!)!);
  const soundExports = exportsOf(sound);

  expect(soundExports.map(({ name }) => name).sort()).toEqual([
    'SoundMixer',
    'SoundOptions',
    'SoundPlayback',
    'SoundPlayer',
    'injectSound',
    'provideSound',
  ]);

  const upstreamSoundImport = program
    .getSourceFile(sound)!
    .statements.filter(isImportDeclaration)
    .find(({ moduleSpecifier }) => isStringLiteral(moduleSpecifier) && moduleSpecifier.text === '@pixi/sound');

  expect(upstreamSoundImport).toBeDefined();

  const upstreamSound = checker.getSymbolAtLocation(upstreamSoundImport!.moduleSpecifier)!;
  const upstreamSoundNames = new Set(checker.getExportsOfModule(upstreamSound).map(({ name }) => name));

  expect(soundExports.filter(({ name }) => upstreamSoundNames.has(name)).map(({ name }) => name)).toEqual([]);

  const exportsByEntry = { pixora: coreExports, 'pixora/3d': exportsOf(threeD), 'pixora/sound': soundExports };
  const collisions = Object.entries(exportsByEntry).flatMap(([name, symbols]) =>
    symbols.filter((symbol) => pixiNames.has(symbol.name)).map((symbol) => `${name}.${symbol.name}`),
  );

  expect(collisions.sort(), `Pixora export names also exported by pixi.js: ${collisions.join(', ')}`).toEqual([]);
});

function entryGraph(entry: string, extension: '.js' | '.d.ts') {
  const pending = [new URL(entry, dist)];
  const seen = new Set<string>();
  const external = new Set<string>();

  for (const file of pending) {
    if (seen.has(file.href)) {
      continue;
    }

    seen.add(file.href);

    const { importedFiles, typeReferenceDirectives } = preProcessFile(readFileSync(file, 'utf8'), true, true);

    for (const { fileName } of [...importedFiles, ...typeReferenceDirectives]) {
      if (fileName.startsWith('.')) {
        pending.push(new URL(fileName.replace(/(?:\.d)?\.js$/, extension), file));
      } else {
        external.add(fileName);
      }
    }
  }

  return { seen, external };
}

test('ships an independent core JS and declaration graph', () => {
  const optionalEntry = /^(?:@pixi|pixora)\/(?:3d|sound)(?:\/|$)/;

  for (const entry of ['index.js', 'index.d.ts']) {
    expect(readFileSync(new URL(entry, dist), 'utf8')).toMatch(/export \* from ['"]pixi\.js['"]/);
  }

  expect([...entryGraph('index.js', '.js').external]).not.toEqual(
    expect.arrayContaining([expect.stringMatching(optionalEntry)]),
  );
  expect([...entryGraph('index.d.ts', '.d.ts').external]).not.toEqual(
    expect.arrayContaining([expect.stringMatching(optionalEntry)]),
  );
  expect(entryGraph('3d.js', '.js').external).toContain('@pixi/3d');
  expect(entryGraph('3d.d.ts', '.d.ts').external).toContain('@pixi/3d');
  expect(entryGraph('sound.js', '.js').external).toContain('@pixi/sound');
  expect(entryGraph('sound.d.ts', '.d.ts').external).toContain('@pixi/sound');

  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
    import { registerHooks } from 'node:module';
    import { strict as assert } from 'node:assert';
    let loadingCore = true;
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (loadingCore) {
          assert.doesNotMatch(specifier, ${optionalEntry});
        }
        if (context.parentURL?.startsWith(${JSON.stringify(dist.href)})) {
          assert.ok(!specifier.endsWith('.json'), 'The built package must inline its version');
          if (!specifier.startsWith('.')) {
            // Resolve dependencies from the library's pnpm importer for this unpacked build.
            return nextResolve(specifier, { ...context, parentURL: import.meta.url });
          }
        }
        return nextResolve(specifier, context);
      },
    });
    const core = await import(${JSON.stringify(new URL('index.js', dist).href)});
    const pixi = await import('pixi.js');
    assert.equal(core.Container, pixi.Container);
    assert.ok(core.ScrollList.prototype instanceof core.Panel);
    assert.equal(core.version, ${JSON.stringify(sourceManifest.version)});
    assert.equal(core.signal(42).value, 42);
    assert.ok(core.defineObject(() => ({})).prototype instanceof core.ContainerObject);
    assert.ok(core.defineScene(() => undefined).prototype instanceof core.Scene);
    for (const hook of ['onInit', 'onUpdate', 'onDestroy', 'onPrepare', 'onEnter', 'onExit', 'onPause', 'onResume']) {
      assert.equal(typeof core[hook], 'function');
    }
    loadingCore = false;
    const entry = await import(${JSON.stringify(new URL('3d.js', dist).href)});
    assert.ok(entry.View3D.prototype instanceof core.GameObject);
    assert.ok(entry.Object3D.prototype instanceof core.GameObject);
    `,
    ],
    { cwd: fileURLToPath(new URL('../', import.meta.url)) },
  );
});

test('ships ESLint independently of the game runtime', () => {
  for (const extension of ['.js', '.d.ts'] as const) {
    const lintEntry = `eslint${extension}`;
    const lintGraph = entryGraph(lintEntry, extension);

    expect([...lintGraph.seen]).toEqual([new URL(lintEntry, dist).href]);
    expect([...lintGraph.external].sort()).toEqual(extension === '.js' ? ['node:fs', 'node:path'] : ['eslint']);

    for (const name of ['index', '3d', 'sound']) {
      const runtime = entryGraph(`${name}${extension}`, extension);

      expect(runtime.seen.has(new URL(lintEntry, dist).href)).toBe(false);
      expect([...runtime.external]).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(?:eslint|pixora\/eslint|node:fs|node:path)$/)]),
      );
    }
  }

  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
      import { strict as assert } from 'node:assert';
      import plugin from 'pixora/eslint';
      const [recommended] = plugin.configs.recommended;
      assert.equal(recommended.plugins.pixora, plugin);
      assert.equal(Object.keys(plugin.rules).length, 6);
      assert.deepEqual(Object.values(recommended.rules), Array(6).fill('error'));
      `,
    ],
    { cwd: fileURLToPath(dist) },
  );
});
