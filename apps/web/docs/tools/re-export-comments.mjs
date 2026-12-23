import { fileURLToPath } from 'node:url';

import { Converter, ReflectionKind } from 'typedoc';
import { isExportDeclaration, isNamedExports, isStringLiteral } from 'typescript';

const barrels = ['index.ts', 'di/injector.ts'].map((file) =>
  fileURLToPath(new URL(`../../../../libs/core/src/${file}`, import.meta.url)),
);

function externalSpecifiers(source) {
  const specifiers = [];

  for (const statement of source.statements.filter(isExportDeclaration)) {
    const { exportClause, moduleSpecifier } = statement;

    if (exportClause && isNamedExports(exportClause) && moduleSpecifier && isStringLiteral(moduleSpecifier)) {
      if (!moduleSpecifier.text.startsWith('.')) {
        specifiers.push(...exportClause.elements);
      }
    }
  }

  return specifiers;
}

export function load(app) {
  const comments = new Map();

  app.converter.on(Converter.EVENT_BEGIN, () => comments.clear());

  function commentFor(context, name) {
    if (comments.size === 0) {
      for (const file of barrels) {
        const source = context.program.getSourceFile(file);

        for (const specifier of externalSpecifiers(source)) {
          comments.set(specifier.name.text, context.getNodeComment(specifier, false));
        }
      }
    }

    // TypeDoc prefers the upstream comment over a local export specifier comment by default.
    return comments.get(name)?.clone();
  }

  app.converter.on(Converter.EVENT_CREATE_DECLARATION, (context, declaration) => {
    if (declaration.flags.isExternal && !declaration.kindOf(ReflectionKind.Function)) {
      declaration.comment = commentFor(context, declaration.name) ?? declaration.comment;
    }
  });

  app.converter.on(Converter.EVENT_CREATE_SIGNATURE, (context, signature) => {
    if (signature.parent.flags.isExternal && signature.parent.kindOf(ReflectionKind.Function)) {
      signature.comment = commentFor(context, signature.name) ?? signature.comment;
    }
  });
}
