import { expect, test, vi } from 'vitest';

import { effect, Scope } from '../index.js';

test('disposes children first, then cleanups in reverse registration order', () => {
  const parent = new Scope();
  const child = parent.createChild();
  const grandchild = child.createChild();
  const calls: string[] = [];

  parent.onDestroy(() => calls.push('first parent cleanup'));
  parent.onDestroy(() => {
    calls.push('second parent cleanup');
    parent.dispose();
  });
  child.onDestroy(() => calls.push('child cleanup'));
  grandchild.onDestroy(() => calls.push('grandchild cleanup'));

  expect(parent.disposed).toBe(false);
  parent.dispose();
  parent.dispose();

  expect(parent.disposed).toBe(true);
  expect(child.disposed).toBe(true);
  expect(grandchild.disposed).toBe(true);
  expect(calls).toEqual(['grandchild cleanup', 'child cleanup', 'second parent cleanup', 'first parent cleanup']);
});

test('detaches a disposed child from its parent', () => {
  const parent = new Scope();
  const child = parent.createChild();
  const disposeChild = vi.spyOn(child, 'dispose');

  child.dispose();
  expect(parent.disposed).toBe(false);
  parent.dispose();

  expect(disposeChild).toHaveBeenCalledTimes(1);
});

test('unregisters individual cleanup registrations without running them', () => {
  const scope = new Scope();
  const cleanup = vi.fn();
  const unregister = scope.onDestroy(cleanup);

  scope.onDestroy(cleanup);
  unregister();
  unregister();
  expect(cleanup).not.toHaveBeenCalled();

  scope.dispose();
  expect(cleanup).toHaveBeenCalledTimes(1);
});

test('runs late cleanup immediately and rejects new activity on a disposed scope', () => {
  const scope = new Scope();
  const cleanup = vi.fn();

  scope.dispose();

  const unregister = scope.onDestroy(cleanup);

  expect(cleanup).toHaveBeenCalledTimes(1);
  unregister();
  expect(() => scope.run(vi.fn())).toThrow(/disposed/);
  expect(() => scope.createChild()).toThrow(/disposed/);
  expect(cleanup).toHaveBeenCalledTimes(1);
});

test('reports disposal errors after finishing child and parent cleanups', () => {
  const scope = new Scope();
  const child = scope.createChild();
  const childError = new Error('child cleanup failed');
  const parentError = new Error('parent cleanup failed');
  const finish = vi.fn();

  scope.onDestroy(finish);
  scope.onDestroy(() => {
    throw parentError;
  });
  child.onDestroy(() => {
    throw childError;
  });

  expect(() => scope.dispose()).toThrow(expect.objectContaining({ errors: [childError, parentError] }));
  expect(finish).toHaveBeenCalledTimes(1);
  expect(() => scope.dispose()).not.toThrow();
});

test('rethrows a single disposal error', () => {
  const scope = new Scope();
  const failure = new Error('cleanup failed');

  scope.onDestroy(() => {
    throw failure;
  });

  expect(() => scope.dispose()).toThrow(failure);
});

test('restores the previous scope after a nested run throws', () => {
  const parent = new Scope();
  const child = parent.createChild();
  const childCleanup = vi.fn();
  const parentCleanup = vi.fn();
  const failure = new Error('nested run failed');
  const result = parent.run(() => {
    expect(() =>
      child.run(() => {
        effect(() => childCleanup);

        throw failure;
      }),
    ).toThrow(failure);

    effect(() => parentCleanup);

    return 42;
  });

  expect(result).toBe(42);
  expect(() => effect(vi.fn())).toThrow(/active scope/);
  child.dispose();
  expect(childCleanup).toHaveBeenCalledTimes(1);
  expect(parentCleanup).not.toHaveBeenCalled();
  parent.dispose();
  expect(parentCleanup).toHaveBeenCalledTimes(1);
});

test('only keeps the scope active until a synchronous call returns', async () => {
  const scope = new Scope();
  const promise = scope.run(async () => {
    await Promise.resolve();

    expect(() => effect(vi.fn())).toThrow(/active scope/);
  });

  await promise;

  scope.dispose();
});
