import assert from 'node:assert/strict';

import { Linter } from 'eslint';
import { test } from 'vitest';

import rule from './max-logical-nesting.mjs';

const linter = new Linter();
const ruleId = 'workspace/max-logical-nesting';

function verify(source, { max } = {}) {
  const config = {
    plugins: { workspace: { rules: { 'max-logical-nesting': rule } } },
    rules: { [ruleId]: max === undefined ? 'error' : ['error', { max }] },
  };

  return linter.verify(source, config);
}

test('allows flat chains and two levels of logical groups', () => {
  for (const expression of ['a && (b && (c && d))', 'a && (b || c)', '(a ?? b) && (c || d)', 'a || f(b && (c || d))']) {
    assert.deepEqual(verify(expression), []);
  }
});

test('reports the outermost group once, including across negation and parentheses', () => {
  for (const expression of ['a || (b && (c || d))', 'a || !(b && (c ?? d))', '((a || b) && c) || (d && (e || f))']) {
    const messages = verify(expression);

    assert.equal(messages.length, 1);
    assert.equal(messages[0].ruleId, ruleId);
    assert.equal(messages[0].endColumn, expression.length + 1);
    assert.match(messages[0].message, /3 levels/);
  }

  assert.equal(verify('a || (b && (c || (d && e)))').length, 1);
  assert.equal(verify('f(a || (b && (c || d)), e || (f && (g || h)))').length, 2);
});

test('supports a configurable maximum', () => {
  assert.deepEqual(verify('a || (b && (c || d))', { max: 3 }), []);
  assert.equal(verify('a && (b || c)', { max: 1 })[0].ruleId, ruleId);
});
