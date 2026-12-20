import type { ReadonlySignal } from '@preact/signals-core';

import { effect } from './effect.js';
import type { Scope } from './scope.js';
import { throwCollectedErrors } from './throw-collected-errors.js';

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
    if (this.flushing) {
      return;
    }

    const { writes } = this.pending;
    const errors: unknown[] = [];

    this.pending = createFrame();
    this.flushing = true;

    try {
      for (const write of writes.values()) {
        try {
          write();
        } catch (error) {
          errors.push(error);
        }
      }
    } finally {
      this.flushing = false;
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
