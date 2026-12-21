const siblings = new Set(['JSXElement', 'JSXFragment', 'JSXExpressionContainer']);
const literalElements = new Set(['pre', 'code', 'textarea', 'script', 'style']);

function isLiteralElement(node) {
  const name = node.openingElement?.name?.name;

  return typeof name === 'string' && literalElements.has(name.toLowerCase());
}

function isSibling(node) {
  const expression = node.expression;

  // Astro uses a string expression to preserve significant inline spacing.
  if (expression?.type === 'Literal' && typeof expression.value === 'string' && !expression.value.trim()) {
    return false;
  }

  return siblings.has(node.type) && expression?.type !== 'JSXEmptyExpression';
}

export default {
  meta: {
    type: 'layout',
    docs: { description: 'Separate multiline sibling template elements and blocks with a blank line.' },
    fixable: 'whitespace',
    schema: [],
    messages: { missing: 'Separate sibling template elements with a blank line.' },
  },
  create(context) {
    const source = context.sourceCode;

    function check(node, children) {
      if (isLiteralElement(node) || source.getAncestors(node).some(isLiteralElement)) {
        return;
      }

      const elements = (children ?? []).filter(isSibling);

      for (let index = 1; index < elements.length; index++) {
        const previousEnd = elements[index - 1].range[1];
        const nextStart = elements[index].range[0];
        const gap = source.text.slice(previousEnd, nextStart);

        // Inline text and comments retain their spacing and association with nearby elements.
        if (!/^[\t \r\n]+$/.test(gap) || !gap.includes('\n') || /\n[\t \r]*\n/.test(gap)) {
          continue;
        }

        context.report({
          loc: source.getLocFromIndex(nextStart),
          messageId: 'missing',
          fix: (fixer) => fixer.insertTextAfterRange([previousEnd, previousEnd], gap.includes('\r\n') ? '\r\n' : '\n'),
        });
      }
    }

    const children = (node) => check(node, node.children);

    return {
      AstroFragment: children,
      JSXElement: children,
      JSXFragment: children,
    };
  },
};
