const pixoraBases = new Map(
  Object.entries({
    pixora: new Set([
      'Scene',
      'GameObject',
      'ContainerObject',
      'SpriteObject',
      'TextObject',
      'GraphicsObject',
      'Button',
      'Label',
      'Panel',
      'VirtualGamepad',
      'VirtualButton',
      'VirtualJoystick',
    ]),
    'pixora/3d': new Set([
      'Object3D',
      'View3D',
      'Container3DObject',
      'Mesh3DObject',
      'Model3DObject',
      'Camera3DObject',
    ]),
  }),
);
const pixoraFactories = new Map([['pixora', new Set(['defineObject', 'defineScene'])]]);
const updateHook = new Map([['pixora', new Set(['onUpdate'])]]);

function definition(sourceCode, identifier) {
  for (let scope = sourceCode.getScope(identifier); scope; scope = scope.upper) {
    const binding = scope.set.get(identifier.name);

    if (binding) {
      return binding.defs[0];
    }
  }

  return undefined;
}

function propertyName(node) {
  if (node.key?.type === 'Literal' || node.property?.type === 'Literal') {
    return (node.key ?? node.property).value;
  }

  return node.computed ? undefined : (node.key ?? node.property)?.name;
}

function importedFromPixora(sourceCode, node, exportsByPackage) {
  if (node.type === 'Identifier') {
    const binding = definition(sourceCode, node);

    return (
      binding?.node.type === 'ImportSpecifier' &&
      exportsByPackage.get(binding.parent.source.value)?.has(binding.node.imported.name ?? binding.node.imported.value)
    );
  }

  if (node.type === 'MemberExpression' && node.object.type === 'Identifier') {
    const binding = definition(sourceCode, node.object);

    return (
      binding?.node.type === 'ImportNamespaceSpecifier' &&
      exportsByPackage.get(binding.parent.source.value)?.has(propertyName(node))
    );
  }

  return false;
}

function extendsPixora(sourceCode, base, visited = new Set()) {
  if (!base || visited.has(base)) {
    return false;
  }

  visited.add(base);

  if (importedFromPixora(sourceCode, base, pixoraBases)) {
    return true;
  }

  if (base.type === 'CallExpression') {
    return importedFromPixora(sourceCode, base.callee, pixoraFactories);
  }

  const candidate = base.type === 'Identifier' ? definition(sourceCode, base)?.node : base;

  switch (candidate?.type) {
    case 'ClassDeclaration':
    case 'ClassExpression':
      return extendsPixora(sourceCode, candidate.superClass, visited);
    case 'VariableDeclarator':
      return extendsPixora(sourceCode, candidate.init, visited);
    default:
      return false;
  }
}

function emptyBlock(body) {
  return body?.type === 'BlockStatement' && body.body.length === 0;
}

export function emptyUpdate(context) {
  const { sourceCode } = context;
  const report = (node) => context.report({ node, messageId: 'empty' });

  return {
    CallExpression(node) {
      const [callback] = node.arguments;

      if (
        (callback?.type === 'ArrowFunctionExpression' || callback?.type === 'FunctionExpression') &&
        emptyBlock(callback.body) &&
        importedFromPixora(sourceCode, node.callee, updateHook)
      ) {
        report(node);
      }
    },
    MethodDefinition(node) {
      if (
        node.kind === 'method' &&
        !node.static &&
        propertyName(node) === 'onUpdate' &&
        emptyBlock(node.value.body) &&
        extendsPixora(sourceCode, node.parent.parent.superClass)
      ) {
        report(node);
      }
    },
  };
}
