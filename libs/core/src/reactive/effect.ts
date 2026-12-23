import { effect as preactEffect } from '@preact/signals-core';

import { getActiveScope, type Scope, withoutActiveScope } from './scope';

const deferredEffects = new WeakMap<Scope, Set<() => void>>();

export function deferEffects<T>(scope: Scope, fn: () => T): { value: T; startEffects: () => void } {
  const pending = new Set<() => void>();

  deferredEffects.set(scope, pending);

  try {
    return {
      value: fn(),
      startEffects: () => {
        for (const start of pending) {
          pending.delete(start);
          start();
        }
      },
    };
  } finally {
    deferredEffects.delete(scope);
  }
}

/**
 * Owns a Preact effect in the active scope. Effects declared during game object
 * construction start after onInit. Other scoped effects start immediately.
 * A cleanup returned by `fn` runs before the next execution or on disposal.
 * The callback and its cleanup run without an active scope. Creating an effect
 * from either requires an explicit `scope.run()` call.
 * Creating an effect throws unless a live scope is active. The returned function
 * disposes the effect early.
 *
 * @param fn - Reads the signals to track and optionally returns a cleanup.
 * @throws If called outside a live scope.
 *
 * @example
 * ```ts
 * import { effect, Scope, signal } from 'pixora';
 *
 * const score = signal(0);
 * const scope = new Scope();
 * scope.run(() => effect(() => console.log(score.value)));
 * score.value += 10;
 * scope.dispose();
 * ```
 */
export function effect(fn: () => void | (() => void)): () => void {
  const scope = getActiveScope();

  if (!scope || scope.disposed) {
    throw new Error('Pixora effect requires an active scope. Create it inside scope.run().');
  }

  const pending = deferredEffects.get(scope);

  if (!pending) {
    return startEffect(scope, fn);
  }

  let stop: (() => void) | undefined;
  let cancelled = false;
  const start = () => {
    unregister();
    stop = startEffect(scope, fn);

    if (cancelled) {
      stop();
    }
  };

  const cancel = () => {
    cancelled = true;
    pending.delete(start);
    stop?.();
  };

  const unregister = scope.onDestroy(cancel);

  pending.add(start);

  return () => {
    unregister();
    cancel();
  };
}

function startEffect(scope: Scope, fn: () => void | (() => void)): () => void {
  const stop = preactEffect(() => {
    const cleanup = withoutActiveScope(fn);

    return typeof cleanup === 'function' ? () => withoutActiveScope(cleanup) : undefined;
  });
  const unregister = scope.onDestroy(stop);

  return () => {
    unregister();
    stop();
  };
}
