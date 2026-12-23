import { InjectionToken } from '../di/injector';
import { getActiveScope, type Scope } from '../reactive/scope';

type Owner = Pick<Scope, 'onDestroy'>;
type Unsubscribe = () => void;
type Handler<T> = (payload: T) => void;

/** Dispatches typed, transient messages synchronously in subscription order. */
export type EventBus<Events extends object = Record<string, unknown>> = {
  /** Removes all current subscriptions. */
  clear: () => void;
  /** Sends a message synchronously. Skips subscribers removed during emission and reports handler errors. */
  emit: <Key extends keyof Events>(event: Key, payload: Events[Key]) => void;
  /**
   * Subscribes until the returned function is called, the explicit or active scope is
   * disposed, or the bus closes. Call the returned function yourself when there is no owner.
   */
  on: <Key extends keyof Events>(event: Key, handler: Handler<Events[Key]>, scope?: Owner) => Unsubscribe;
  /** Uses the same ownership as on(). Unsubscribes before invoking the handler, including for recursive emits. */
  once: <Key extends keyof Events>(event: Key, handler: Handler<Events[Key]>, scope?: Owner) => Unsubscribe;
};

/** Injects the app bus or a scene override. Use inject<EventBus<MyEvents>>(EventBus) for typed messages. */
export const EventBus = new InjectionToken<EventBus>('Pixora event bus');

type Subscription = {
  invoke: Handler<unknown>;
  unsubscribe: Unsubscribe;
  unregister?: Unsubscribe;
};

/**
 * Creates an independent bus. Disposing its owner clears subscriptions and closes the bus.
 * @param owner - Cleanup owner. Defaults to the active scope, if any.
 *
 * @example
 * ```ts
 * import { createEventBus, Scope } from 'pixora';
 *
 * const scope = new Scope();
 * const events = createEventBus<{ scored: number }>(scope);
 * events.once('scored', (points) => console.log(points));
 * events.emit('scored', 10);
 * scope.dispose();
 * ```
 */
export function createEventBus<Events extends object>(owner: Owner | undefined = getActiveScope()): EventBus<Events> {
  const handlers = new Map<keyof Events, Set<Subscription>>();
  let closed = false;

  function clear(): void {
    for (const bucket of handlers.values()) {
      for (const subscription of bucket) {
        subscription.unsubscribe();
      }
    }
  }

  function on<Key extends keyof Events>(
    event: Key,
    handler: Handler<Events[Key]>,
    scope: Owner | undefined = getActiveScope(),
  ): Unsubscribe {
    if (closed) {
      return () => undefined;
    }

    const bucket = handlers.get(event) ?? new Set<Subscription>();
    const subscription: Subscription = {
      invoke: (payload) => handler(payload as Events[Key]),
      unsubscribe() {
        if (!bucket.delete(subscription)) {
          return;
        }

        subscription.unregister?.();
        subscription.unregister = undefined;

        if (bucket.size === 0) {
          handlers.delete(event);
        }
      },
    };

    handlers.set(event, bucket);
    bucket.add(subscription);
    subscription.unregister = scope?.onDestroy(subscription.unsubscribe);

    return subscription.unsubscribe;
  }

  owner?.onDestroy(() => {
    closed = true;
    clear();
  });

  return {
    clear,
    on,
    emit(event, payload) {
      const bucket = handlers.get(event);

      if (!bucket) {
        return;
      }

      for (const subscription of [...bucket]) {
        if (!bucket.has(subscription)) {
          continue;
        }

        try {
          subscription.invoke(payload);
        } catch (error) {
          console.error('Pixora event handler error', error);
        }
      }
    },
    once(event, handler, scope) {
      const unsubscribe = on(
        event,
        (payload) => {
          unsubscribe();
          handler(payload);
        },
        scope,
      );

      return unsubscribe;
    },
  };
}
