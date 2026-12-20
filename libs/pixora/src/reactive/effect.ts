import { effect as preactEffect } from '@preact/signals-core';

import { getActiveScope, withoutActiveScope } from './scope.js';

/**
 * Starts a Preact effect immediately and owns it in the active scope.
 * A cleanup returned by `fn` runs before the next execution or on disposal.
 * The callback and its cleanup run without an active scope. Creating an effect
 * from either requires an explicit `scope.run()` call.
 * Creating an effect throws unless a live scope is active. The returned function
 * disposes the effect early.
 */
export function effect(fn: () => void | (() => void)): () => void {
  const scope = getActiveScope();

  if (!scope || scope.disposed) {
    throw new Error('Pixora effect requires an active scope. Create it inside scope.run().');
  }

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
