import { resolve, sep } from 'node:path';

import * as ts from 'typescript';

const indexes = new WeakMap();

export function publicApiNodes(program, entries) {
  const root = `${resolve(entries[0], '..')}${sep}`;
  const checker = program.getTypeChecker();
  const documentedNodes = new Set();
  const visitedTypes = new Set();

  const isLocal = (node) => node.getSourceFile().fileName.startsWith(root);

  function getReference(name) {
    const symbol = checker.getSymbolAtLocation(name);

    return symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  }

  function visitType(node) {
    if (visitedTypes.has(node)) {
      return;
    }

    visitedTypes.add(node);

    if (ts.isConditionalTypeNode(node)) {
      // Follow the result shapes. The condition is only a constraint.
      visitType(node.trueType);
      visitType(node.falseType);

      return;
    }

    if (ts.isTypeLiteralNode(node)) {
      for (const member of node.members) {
        documentedNodes.add(member);
      }
    }

    if (ts.isTypeReferenceNode(node)) {
      for (const declaration of getReference(node.typeName)?.declarations ?? []) {
        if (isLocal(declaration) && ts.isTypeAliasDeclaration(declaration)) {
          visitType(declaration.type);
        }
      }
    }

    ts.forEachChild(node, visitType);
  }

  function visitSignature(node) {
    const annotations = [
      node.type,
      ...(node.parameters ?? []).map((parameter) => parameter.type),
      ...(node.typeParameters ?? []).map((parameter) => parameter.constraint),
    ];

    for (const annotation of annotations) {
      if (annotation) {
        visitType(annotation);
      }
    }
  }

  function isExposedClassMember(member) {
    return (
      !ts.isClassStaticBlockDeclaration(member) &&
      member.name?.kind !== ts.SyntaxKind.PrivateIdentifier &&
      !(ts.getCombinedModifierFlags(member) & ts.ModifierFlags.Private) &&
      !checker.isImplementationOfOverload(member)
    );
  }

  function visitClass(node) {
    if (visitedTypes.has(node)) {
      return;
    }

    visitedTypes.add(node);

    for (const member of node.members) {
      if (!isExposedClassMember(member)) {
        continue;
      }

      documentedNodes.add(member);
      visitSignature(member);
    }

    const heritage = node.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword);

    for (const base of heritage?.types ?? []) {
      for (const declaration of getReference(base.expression)?.declarations ?? []) {
        if (isLocal(declaration) && ts.isClassDeclaration(declaration)) {
          // The base name may be private even though its members are inherited by the API.
          visitClass(declaration);
        }
      }
    }
  }

  function visitExport(symbol) {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

    if (!target.declarations?.some(isLocal)) {
      // Check the local comment on the re-export of an upstream symbol.
      const next = symbol.flags & ts.SymbolFlags.Alias && checker.getImmediateAliasedSymbol(symbol);

      if (next?.declarations?.some(isLocal)) {
        visitExport(next);
      } else {
        for (const declaration of symbol.declarations?.filter(isLocal) ?? []) {
          documentedNodes.add(declaration);
        }
      }

      return;
    }

    for (const declaration of target.declarations.filter(isLocal)) {
      if (checker.isImplementationOfOverload(declaration)) {
        continue;
      }

      documentedNodes.add(declaration);
      visitSignature(declaration);

      if (ts.isClassDeclaration(declaration)) {
        visitClass(declaration);
      }
    }
  }

  for (const entry of entries) {
    const source = program.getSourceFile(entry);
    const module = source && checker.getSymbolAtLocation(source);

    if (!module) {
      throw new Error(`Cannot find the Pixora public entry ${entry} in the lint project.`);
    }

    for (const symbol of checker.getExportsOfModule(module)) {
      visitExport(symbol);
    }
  }

  return documentedNodes;
}

export function hasDoc(node) {
  return ts.getJSDocCommentsAndTags(node).some((doc) => ts.isJSDoc(doc) && Boolean(doc.comment));
}

function indexByFile(program, entries) {
  const index = new Map();

  for (const node of publicApiNodes(program, entries)) {
    const file = node.getSourceFile();
    const nodes = index.get(file) ?? [];

    nodes.push(node);
    index.set(file, nodes);
  }

  return index;
}

export default {
  meta: {
    type: 'problem',
    schema: [{ type: 'array', items: { type: 'string' }, minItems: 1 }],
    messages: { missing: 'Document {{name}} with JSDoc for the Pixora public API.' },
  },
  create(context) {
    const { program, esTreeNodeToTSNodeMap } = context.sourceCode.parserServices;
    let byFile = indexes.get(program);

    if (!byFile) {
      byFile = indexByFile(program, context.options[0]);
      indexes.set(program, byFile);
    }

    return {
      Program(node) {
        const source = esTreeNodeToTSNodeMap.get(node);

        for (const declaration of byFile.get(source) ?? []) {
          if (!hasDoc(declaration)) {
            const name = declaration.name ?? declaration;
            const start = context.sourceCode.getLocFromIndex(name.getStart(source));
            const end = context.sourceCode.getLocFromIndex(name.getEnd());

            context.report({
              loc: { start, end },
              messageId: 'missing',
              data: { name: declaration.name?.getText() ?? 'the constructor' },
            });
          }
        }
      },
    };
  },
};
