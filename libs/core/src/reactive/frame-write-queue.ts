import type { ReadonlySignal } from '@preact/signals-core';

import { effect } from './effect';
import type { Scope } from './scope';
import { throwCollectedErrors } from './throw-collected-errors';

type WriteRegistration = {
  key: symbol;
  unregister: () => void;
};

function createFrame() {
  return {
    byTarget: new Map<object, Map<string | symbol, WriteRegistration>>(),
    writes: new Map<symbol, () => void>(),
  };
}

export class FrameWriteQueue {
  private pending = createFrame();
  private flushing = false;

  constructor(private readonly requestRender?: () => void) {}

  enqueue<T extends object, K extends keyof T>(scope: Scope, target: T, property: K, value: T[K]): void {
    if (scope.disposed) {
      return;
    }

    const { byTarget, writes } = this.pending;
    const propertyKey = typeof property === 'symbol' ? property : String(property);
    const properties = byTarget.get(target) ?? new Map<string | symbol, WriteRegistration>();
    const previous = properties.get(propertyKey);
    const key = previous?.key ?? Symbol();

    previous?.unregister();

    const unregister = scope.onDestroy(() => {
      writes.delete(key);
      properties.delete(propertyKey);

      if (properties.size === 0) {
        byTarget.delete(target);
      }
    });

    byTarget.set(target, properties);
    properties.set(propertyKey, { key, unregister });
    writes.set(key, () => {
      unregister();
      target[property] = value;
    });
  }

  flush(): void {
    if (this.flushing || this.pending.writes.size === 0) {
      return;
    }

    const { writes } = this.pending;
    const errors: unknown[] = [];
    let applied = false;

    this.pending = createFrame();
    this.flushing = true;

    try {
      for (const write of writes.values()) {
        try {
          write();
          applied = true;
        } catch (error) {
          errors.push(error);
        }
      }
    } finally {
      this.flushing = false;
    }

    if (applied) {
      this.requestRender?.();
    }

    throwCollectedErrors(errors, 'Pixora frame writes failed.');
  }
}

export function bindFrameWrite<T extends object, K extends keyof T>(
  scope: Scope,
  queue: FrameWriteQueue,
  source: ReadonlySignal<T[K]>,
  target: T,
  property: K,
): void {
  scope.run(() => {
    effect(() => queue.enqueue(scope, target, property, source.value));
  });
}
