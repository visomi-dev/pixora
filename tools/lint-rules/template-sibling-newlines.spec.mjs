import assert from 'node:assert/strict';
import test from 'node:test';

import * as parser from 'astro-eslint-parser';
import { Linter } from 'eslint';

import rule from './template-sibling-newlines.mjs';

test('separates multiline Astro siblings and preserves literal content', () => {
  const config = {
    files: ['**/*.astro'],
    languageOptions: { parser },
    plugins: { workspace: { rules: { 'template-sibling-newlines': rule } } },
    rules: { 'workspace/template-sibling-newlines': 'error' },
  };
  const source = `<div>
  <p>Hello</p>
  <p>World</p>
</div>
<pre>
  <span>A</span>
  <span>B</span>
</pre>

<a>
  Continue{' '}
  <span>→</span>
</a>`;
  const expected = source.replace('</p>\n  <p>', '</p>\n\n  <p>').replace('</div>\n<pre>', '</div>\n\n<pre>');
  const result = new Linter().verifyAndFix(source, config, { filename: 'example.astro' });

  assert.equal(result.output, expected);
  assert.deepEqual(result.messages, []);
});
