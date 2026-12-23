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

export function omitRepeatedDefault(parts, value) {
  if (value === undefined) {
    return parts;
  }

  const defaults = [value, value.replace(/^(['"])(.*)\1$/, '$2'), defaultDescriptions.get(value)];
  const summary = parts.map(({ text }) => text).join('');
  const kept = [];
  let start = 0;

  for (const match of summary.matchAll(/(?:^|(?<=[.!?])\s+)Defaults to (.*?)\.(?=\s|$)/gs)) {
    if (defaults.includes(match[1])) {
      kept.push([start, match.index]);
      start = match.index + match[0].length;
    }
  }

  if (kept.length === 0) {
    return parts;
  }

  kept.push([start, summary.length]);
  let offset = 0;

  // Slice the original parts so retained code and links keep their formatting.
  return parts.flatMap((part) => {
    const from = offset;

    offset += part.text.length;
    const text = kept
      .map(([rangeStart, rangeEnd]) => summary.slice(Math.max(from, rangeStart), Math.min(offset, rangeEnd)))
      .join('');

    return text ? [{ ...part, text }] : [];
  });
}
