import { readFileSync } from 'node:fs';

import * as preact from '@preact/signals-core';
import { expect, test, vi } from 'vitest';

import { batch, computed, effect, Scope, signal, untracked, version, type ReadonlySignal, type Signal } from './index';

test('exports the current library version', () => {
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

  expect(version).toBe(manifest.version);
});

test('re-exports the native Preact primitives', () => {
  expect(signal).toBe(preact.signal);
  expect(computed).toBe(preact.computed);
  expect(batch).toBe(preact.batch);
  expect(untracked).toBe(preact.untracked);
});

test('recomputes a diamond once without observing intermediate values', () => {
  const scope = new Scope();
  const source: Signal<number> = signal(1);
  const left = computed(() => source.value * 2);
  const right = computed(() => source.value * 3);
  const combine = vi.fn(() => left.value + right.value);
  const total: ReadonlySignal<number> = computed(combine);
  const observe = vi.fn();

  scope.run(() => effect(() => observe(total.value)));
  source.value = 2;

  expect(observe.mock.calls).toEqual([[5], [10]]);
  expect(combine).toHaveBeenCalledTimes(2);
  scope.dispose();
});

test('batches writes and leaves untracked reads out of the dependencies', () => {
  const scope = new Scope();
  const x = signal(1);
  const y = signal(2);
  const offset = signal(0);
  const observe = vi.fn();

  scope.run(() => effect(() => observe(x.value + y.value + untracked(() => offset.value))));
  offset.value = 1;

  batch(() => {
    x.value = 3;
    y.value = 4;
    expect(observe.mock.calls).toEqual([[3]]);
  });

  expect(observe.mock.calls).toEqual([[3], [8]]);
  scope.dispose();
});
