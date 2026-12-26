function sourceText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }

  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }

  return undefined;
}

export function moduleSources(visit) {
  function check(node, source) {
    const text = sourceText(source);

    if (typeof text === 'string') {
      visit(node, source, text);
    }
  }

  return {
    ImportDeclaration: (node) => check(node, node.source),
    ExportNamedDeclaration: (node) => check(node, node.source),
    ExportAllDeclaration: (node) => check(node, node.source),
    ImportExpression: (node) => check(node, node.source),
    TSImportType: (node) => check(node, node.source ?? node.argument?.literal ?? node.argument),
    TSExternalModuleReference: (node) => check(node, node.expression),
  };
}

export function canReplaceWithPixora(node) {
  if (node.attributes?.length) {
    return false;
  }

  if (node.type === 'ImportDeclaration') {
    return (
      node.specifiers.length > 0 &&
      node.specifiers.every(
        (specifier) =>
          specifier.type === 'ImportSpecifier' && (specifier.imported.name ?? specifier.imported.value) !== 'default',
      )
    );
  }

  if (node.type === 'ExportNamedDeclaration') {
    return (
      node.specifiers.length > 0 &&
      node.specifiers.every(
        (specifier) =>
          specifier.type === 'ExportSpecifier' && (specifier.local.name ?? specifier.local.value) !== 'default',
      )
    );
  }

  // A qualified import type selects a named export. The full module type includes extra Pixora names.
  if (node.type !== 'TSImportType' || node.options) {
    return false;
  }

  let name = node.qualifier;

  while (name?.type === 'TSQualifiedName') {
    name = name.left;
  }

  return name?.type === 'Identifier' && name.name !== 'default';
}
