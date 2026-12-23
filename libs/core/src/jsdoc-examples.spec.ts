import { join } from 'node:path';

import {
  createCompilerHost,
  createProgram,
  createSourceFile,
  findConfigFile,
  flattenDiagnosticMessageText,
  forEachChild,
  getJSDocTags,
  getPreEmitDiagnostics,
  getTextOfJSDocComment,
  JSDocParsingMode,
  parseJsonConfigFileContent,
  readConfigFile,
  sys,
  type JSDocTag,
  type Node,
  type SourceFile,
} from 'typescript';
import { expect, test } from 'vitest';

function examplesIn(source: SourceFile): ReadonlySet<JSDocTag> {
  const tags = new Set<JSDocTag>();

  function visit(node: Node): void {
    for (const tag of getJSDocTags(node)) {
      if (tag.tagName.text === 'example') {
        tags.add(tag);
      }
    }

    forEachChild(node, visit);
  }

  visit(source);

  return tags;
}

test('type-checks the JSDoc examples against the public package entries', () => {
  const root = join(import.meta.dirname, '..');
  const configPath = findConfigFile(root, sys.fileExists, 'tsconfig.lib.json')!;
  const { config } = readConfigFile(configPath, sys.readFile);
  const { fileNames, options } = parseJsonConfigFileContent(config, sys, root);
  const compilerOptions = {
    ...options,
    composite: false,
    declarationMap: false,
    emitDeclarationOnly: false,
    noEmit: true,
    noUnusedLocals: false,
    rootDir: root,
  };
  const host = createCompilerHost(compilerOptions);
  const examples = new Map<string, { code: string; origin: string }>();

  for (const name of fileNames.filter((file) => file.endsWith('.ts'))) {
    const source = createSourceFile(
      name,
      sys.readFile(name)!,
      { languageVersion: compilerOptions.target!, jsDocParsingMode: JSDocParsingMode.ParseAll },
      true,
    );

    for (const tag of examplesIn(source)) {
      const { line } = source.getLineAndCharacterOfPosition(tag.getStart(source));
      const origin = `${source.fileName}:${line + 1}`;
      const match = /^```ts\r?\n([\s\S]+)\r?\n```$/.exec(getTextOfJSDocComment(tag.comment)?.trim() ?? '');

      expect(match, `Expected a fenced TypeScript example at ${origin}`).not.toBeNull();
      examples.set(join(root, `.jsdoc-example-${examples.size}.ts`), { code: match![1], origin });
    }
  }

  expect(examples.size).toBeGreaterThan(0);

  const readSourceFile = host.getSourceFile.bind(host);

  host.getSourceFile = (name, languageVersion, onError, shouldCreate) => {
    const example = examples.get(name);

    return example
      ? createSourceFile(name, example.code, languageVersion)
      : readSourceFile(name, languageVersion, onError, shouldCreate);
  };

  const program = createProgram([...examples.keys()], compilerOptions, host);
  const errors = getPreEmitDiagnostics(program).map(({ code, file, messageText }) => {
    const origin = file && (examples.get(file.fileName)?.origin ?? file.fileName);

    return `${origin ?? 'Compiler options'} (TS${code}): ${flattenDiagnosticMessageText(messageText, '\n')}`;
  });

  expect(errors).toEqual([]);
});
