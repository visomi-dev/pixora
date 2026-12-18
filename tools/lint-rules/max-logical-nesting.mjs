// Count changes of logical operator within a chain, including through negation.
function operatorOf(node) {
  return node?.type === 'LogicalExpression' ? node.operator : undefined;
}

function isWrapper(node) {
  return node?.type === 'UnaryExpression' && node.operator === '!';
}

function depthOf(node, parentOperator) {
  if (isWrapper(node)) {
    return depthOf(node.argument, parentOperator);
  }

  const operator = operatorOf(node);

  if (!operator) {
    return 0;
  }

  const group = operator === parentOperator ? 0 : 1;

  return group + Math.max(depthOf(node.left, operator), depthOf(node.right, operator));
}

export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Limit nesting of mixed logical operator groups.' },
    schema: [
      {
        type: 'object',
        properties: { max: { type: 'integer', minimum: 0 } },
        additionalProperties: false,
      },
    ],
    messages: { tooDeep: 'Logical expression has {{depth}} levels of nesting. The maximum is {{max}}.' },
  },
  create(context) {
    const max = context.options[0]?.max ?? 2;

    function check(node) {
      if (!operatorOf(node)) {
        return;
      }

      let parent = node.parent;

      while (isWrapper(parent)) {
        parent = parent.parent;
      }

      if (operatorOf(parent)) {
        return;
      }

      const depth = depthOf(node);

      if (depth > max) {
        context.report({ node, messageId: 'tooDeep', data: { depth, max } });
      }
    }

    return { LogicalExpression: check };
  },
};
