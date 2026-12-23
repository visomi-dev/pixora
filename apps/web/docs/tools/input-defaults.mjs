import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  createSourceFile,
  isCallExpression,
  isClassDeclaration,
  isPropertyDeclaration,
  ScriptTarget,
} from 'typescript';

const root = new URL('../../../../', import.meta.url);
const sourceFiles = new Map();

export function inputDefault(project, member) {
  const symbol = project.getSymbolIdFromReflection(member);

  if (symbol?.packageName !== 'pixora') {
    return;
  }

  let fields = sourceFiles.get(symbol.packagePath);

  if (!fields) {
    fields = inputDefaultsFor(symbol.packagePath);
    sourceFiles.set(symbol.packagePath, fields);
  }

  return fields.get(symbol.qualifiedName);
}

function inputDefaultsFor(packagePath) {
  const path = new URL(`libs/core/${packagePath}`, root);
  const file = createSourceFile(fileURLToPath(path), readFileSync(path, 'utf8'), ScriptTarget.Latest, true);
  const fields = new Map();

  for (const declaration of file.statements.filter(isClassDeclaration)) {
    for (const field of declaration.members.filter(isPropertyDeclaration)) {
      const initializer = field.initializer;

      if (!initializer || !isCallExpression(initializer) || initializer.expression.getText(file) !== 'input') {
        continue;
      }

      fields.set(`${declaration.name?.text}.${field.name.getText(file)}`, initializer.arguments[0]?.getText(file));
    }
  }

  return fields;
}

const defaultDescriptions = new Map([
  ['0', 'zero'],
  ['1', 'one'],
  ['0xffffff', 'white'],
  ['{ fill: 0xffffff, fontSize: 16 }', 'white text at 16 logical pixels'],
  ["''", 'an empty string'],
  ['""', 'an empty string'],
]);

const entities = { '&#39;': "'", '&quot;': '"', '&lt;': '<', '&gt;': '>', '&amp;': '&' };

export function omitRepeatedDefault(summary, value) {
  if (value === undefined) {
    return summary;
  }

  const unquoted = value.replace(/^(['"])(.*)\1$/, '$2');
  const equivalent = defaultDescriptions.get(value);

  return summary
    .replaceAll(/(^|(?<=[.!?])\s+)Defaults to (.*?)\.(?=\s|$)/gs, (sentence, _, phrase) => {
      const described = phrase
        .replace(/^<code>(.*)<\/code>$/, '$1')
        .replaceAll(/&(?:#39|quot|lt|gt|amp);/g, (entity) => entities[entity]);

      return [value, unquoted, equivalent].includes(described) ? '' : sentence;
    })
    .trim();
}
