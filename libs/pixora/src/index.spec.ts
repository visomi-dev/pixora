import { expect, test } from 'vitest';

import { version } from './index.js';

test('exports the current library version', () => {
  expect(version).toBe('0.7.0');
});
