import { expect, test, vi } from 'vitest';

import { computed, Scope, signal } from '../index.js';

import { bindFrameWrite, FrameWriteQueue } from './frame-write-queue.js';

test('applies the latest write for each target and property in first-enqueued order', () => {
  const queue = new FrameWriteQueue();
  const scope = new Scope();
  const log = vi.fn();
  const first = {
    set x(value: number) {
      log('first.x', value);
    },
    set y(value: number) {
      log('first.y', value);
    },
  };
  const second = {
    set x(value: number) {
      log('second.x', value);
    },
  };

  queue.enqueue(scope, first, 'x', 1);
  queue.enqueue(scope, second, 'x', 2);
  queue.enqueue(scope, first, 'y', 3);
  queue.enqueue(scope, first, 'x', 4);
  expect(log).not.toHaveBeenCalled();
  queue.flush();
  queue.flush();

  expect(log.mock.calls).toEqual([
    ['first.x', 4],
    ['second.x', 2],
    ['first.y', 3],
  ]);
  scope.dispose();
});

test('coalesces numeric property aliases and supports symbol keys', () => {
  const queue = new FrameWriteQueue();
  const scope = new Scope();
  const symbol = Symbol();
  const log = vi.fn();
  const target: Record<PropertyKey, number> = {
    set 0(value: number) {
      log(value);
    },
    [symbol]: 0,
  };

  queue.enqueue(scope, target, 0, 1);
  queue.enqueue(scope, target, '0', 2);
  queue.enqueue(scope, target, symbol, 3);
  queue.flush();

  expect(log.mock.calls).toEqual([[2]]);
  expect(target[symbol]).toBe(3);
  scope.dispose();
});

test('queues the initial value and changes until the binding scope is disposed', () => {
  const queue = new FrameWriteQueue();
  const scope = new Scope();
  const unwatched = vi.fn();
  const source = signal(2, { unwatched });
  const derived = computed(() => source.value * 2);
  const target = { x: 0 };

  bindFrameWrite(scope, queue, derived, target, 'x');
  expect(target.x).toBe(0);
  queue.flush();
  expect(target.x).toBe(4);
  source.value = 3;
  queue.flush();
  expect(target.x).toBe(6);

  source.value = 4;
  scope.dispose();
  source.value = 5;
  queue.enqueue(scope, target, 'x', 12);
  queue.flush();

  expect(target.x).toBe(6);
  expect(unwatched).toHaveBeenCalledTimes(1);
});

test('lets the scope of the latest write own the coalesced entry', () => {
  const queue = new FrameWriteQueue();
  const first = new Scope();
  const second = new Scope();
  const target = { x: 0, y: 0 };

  queue.enqueue(first, target, 'x', 1);
  queue.enqueue(second, target, 'x', 2);
  queue.enqueue(second, target, 'y', 2);
  queue.enqueue(first, target, 'y', 1);
  first.dispose();
  queue.flush();

  expect(target).toEqual({ x: 2, y: 0 });
  second.dispose();
});

test('drops writes for a scope disposed during the flush', () => {
  const queue = new FrameWriteQueue();
  const scope = new Scope();
  const child = scope.createChild();
  const target = {
    set trigger(_value: boolean) {
      child.dispose();
    },
    x: 0,
    y: 0,
  };

  queue.enqueue(scope, target, 'trigger', true);
  queue.enqueue(child, target, 'x', 1);
  queue.enqueue(scope, target, 'y', 2);
  queue.flush();

  expect(target.x).toBe(0);
  expect(target.y).toBe(2);
  scope.dispose();
});

test('defers writes enqueued during a flush, including during a failing setter', () => {
  const queue = new FrameWriteQueue();
  const scope = new Scope();
  const failure = new Error('setter failed');
  const log = vi.fn();
  const target = {
    set trigger(_value: boolean) {
      queue.enqueue(scope, other, 'x', 2);
      queue.flush();

      throw failure;
    },
  };
  const other = {
    set x(value: number) {
      log(value);
    },
  };

  queue.enqueue(scope, target, 'trigger', true);
  queue.enqueue(scope, other, 'x', 1);
  expect(() => queue.flush()).toThrow(failure);
  expect(log.mock.calls).toEqual([[1]]);
  queue.flush();
  expect(log.mock.calls).toEqual([[1], [2]]);
  scope.dispose();
});
