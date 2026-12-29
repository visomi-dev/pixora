import assert from 'node:assert/strict';
import { test } from 'node:test';

import { safeInterval } from './surface.mjs';

test('safe intervals handle an inset, an offset canvas, and disjoint bounds', () => {
  const interval = {};

  safeInterval(0, 375, 40, 355, interval);
  assert.deepEqual(interval, { start: 40, size: 315 });
  safeInterval(75, 300, 40, 410, interval);
  assert.deepEqual(interval, { start: 0, size: 300 });
  safeInterval(75, 300, 380, 410, interval);
  assert.deepEqual(interval, { start: 300, size: 0 });
});
