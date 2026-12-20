import { expect, test, vi } from 'vitest';

import { computed, effect, Scope, signal } from '../index.js';

test('cleans up before rerunning and unsubscribes when its scope is disposed', () => {
  const scope = new Scope();
  const watched = vi.fn();
  const unwatched = vi.fn();
  const source = signal(1, { watched, unwatched });
  const derived = computed(() => source.value * 2);
  const calls: string[] = [];

  scope.run(() =>
    effect(() => {
      const value = derived.value;

      calls.push(`run ${value}`);

      return () => calls.push(`cleanup ${value}`);
    }),
  );

  expect(watched).toHaveBeenCalledTimes(1);
  source.value = 2;
  scope.dispose();
  source.value = 3;

  expect(calls).toEqual(['run 2', 'cleanup 2', 'run 4', 'cleanup 4']);
  expect(unwatched).toHaveBeenCalledTimes(1);
});

test('can be disposed early and unregisters from its owner even if cleanup throws', () => {
  const scope = new Scope();
  const caller = new Scope();
  const onDestroy = scope.onDestroy.bind(scope);
  const runRegisteredCleanup = vi.fn();
  const nested = vi.fn();
  const callerCleanup = vi.fn();
  const unwatched = vi.fn();
  const source = signal(1, { unwatched });
  const failure = new Error('cleanup failed');

  vi.spyOn(scope, 'onDestroy').mockImplementation((cleanup) =>
    onDestroy(() => {
      runRegisteredCleanup();
      cleanup();
    }),
  );

  const cleanup = vi.fn((_value: number) => {
    expect(() => effect(nested)).toThrow(/active scope/);

    throw failure;
  });
  const stop = scope.run(() =>
    effect(() => {
      const value = source.value;

      return () => cleanup(value);
    }),
  );

  caller.run(() => {
    expect(stop).toThrow(failure);
    effect(() => callerCleanup);
  });
  expect(unwatched).toHaveBeenCalledTimes(1);
  expect(stop).not.toThrow();
  expect(() => scope.dispose()).not.toThrow();
  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(runRegisteredCleanup).not.toHaveBeenCalled();
  expect(nested).not.toHaveBeenCalled();
  expect(callerCleanup).not.toHaveBeenCalled();
  caller.dispose();
  expect(callerCleanup).toHaveBeenCalledTimes(1);
});

test('requires a live active scope', () => {
  const scope = new Scope();
  const run = vi.fn();

  expect(() => effect(run)).toThrow(/active scope/);
  scope.run(() => {
    scope.dispose();
    expect(() => effect(run)).toThrow(/active scope/);
  });
  expect(run).not.toHaveBeenCalled();
});

test('rejects a nested effect on the first run and releases the subscription', () => {
  const scope = new Scope();
  const watched = vi.fn();
  const unwatched = vi.fn();
  const source = signal(0, { watched, unwatched });
  const run = vi.fn();
  const nested = vi.fn();
  const afterFailure = vi.fn();

  scope.run(() => {
    expect(() =>
      effect(() => {
        run(source.value);
        effect(nested);
      }),
    ).toThrow(/active scope/);
    effect(afterFailure);
  });

  expect(() => effect(nested)).toThrow(/active scope/);
  expect(watched).toHaveBeenCalledTimes(1);
  expect(unwatched).toHaveBeenCalledTimes(1);
  source.value = 1;
  expect(run.mock.calls).toEqual([[0]]);
  expect(nested).not.toHaveBeenCalled();
  expect(afterFailure).toHaveBeenCalledTimes(1);
  scope.dispose();
});

test('a rerun cannot register an effect in the scope that changed the signal', () => {
  const owner = new Scope();
  const writer = new Scope();
  const source = signal(false);
  const nested = vi.fn();
  const writerCleanup = vi.fn();

  owner.run(() =>
    effect(() => {
      if (source.value) {
        effect(nested);
      }
    }),
  );

  writer.run(() => {
    expect(() => {
      source.value = true;
    }).toThrow(/active scope/);
    effect(() => writerCleanup);
  });

  expect(nested).not.toHaveBeenCalled();
  owner.dispose();
  expect(writerCleanup).not.toHaveBeenCalled();
  writer.dispose();
  expect(writerCleanup).toHaveBeenCalledTimes(1);
});

test('releases an effect when its first run disposes its scope', () => {
  const scope = new Scope();
  const unwatched = vi.fn();
  const source = signal(0, { unwatched });
  const cleanup = vi.fn();

  scope.run(() =>
    effect(() => {
      const value = source.value;

      scope.dispose();

      return () => cleanup(value);
    }),
  );

  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(unwatched).toHaveBeenCalledTimes(1);
});
