import type { Scope } from '../reactive/scope.js';

export function listen<T extends Event>(
  scope: Scope,
  target: EventTarget | null,
  type: string,
  handler: (event: T) => void,
  capture = false,
): void {
  if (!target || scope.disposed) {
    return;
  }

  const listener = (event: Event) => handler(event as T);

  target.addEventListener(type, listener, capture);
  scope.onDestroy(() => target.removeEventListener(type, listener, capture));
}
