import { type Scope, withoutActiveScope } from '../reactive/scope';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';
import type { Scene } from '../scenes/scene';

import type { GameObject } from './game-object';

type Prepare = (signal: AbortSignal) => void | Promise<void>;
type Notification = 'onInit' | 'onDestroy' | 'onEnter' | 'onExit' | 'onPause' | 'onResume';

export type Hooks = Partial<Record<Notification, (() => void)[]>> & {
  onUpdate?: ((dt: number) => void)[];
  onPrepare?: Prepare[];
};

export type HookName = keyof Hooks;

export const registeredHooks = Symbol('Pixora registered hooks');

export type HookScope = Scope & { [registeredHooks]?: Hooks };

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    'then' in value &&
    typeof value.then === 'function'
  );
}

export function requireSynchronous(value: unknown, message: string): void {
  if (!isPromiseLike(value)) {
    return;
  }

  // Observe failures from the rejected async API use, including after its first await.
  void Promise.resolve(value).catch(() => undefined);

  throw new Error(message);
}

function getRegisteredHooks(scope: HookScope): Hooks | undefined {
  return scope[registeredHooks];
}

export function clearRegisteredHooks(scope: HookScope): void {
  if (scope[registeredHooks]) {
    delete scope[registeredHooks];
  }
}

export function runNotification(host: GameObject & Pick<Scene<unknown>, Notification>, name: Notification): void {
  const callbacks = getRegisteredHooks(host.scope)?.[name];

  if (!callbacks) {
    host[name]?.();

    return;
  }

  runCallbacks(host, name, callbacks, []);
}

export function runUpdate(host: GameObject, dt: number, requestRender: () => void): void {
  const callbacks = getRegisteredHooks(host.scope)?.onUpdate;

  if (callbacks) {
    requestRender();
    runCallbacks<[dt: number], 'onUpdate'>(host, 'onUpdate', callbacks, [dt]);
  } else if (host.onUpdate) {
    requestRender();
    host.onUpdate(dt);
  }
}

function runCallbacks<Args extends unknown[], Name extends Notification | 'onUpdate'>(
  host: GameObject & Partial<Record<Name, (...args: Args) => void>>,
  name: Name,
  callbacks: readonly ((...args: Args) => void)[],
  args: Args,
): void {
  withoutActiveScope(() => {
    const errors: unknown[] = [];
    const destroy = name === 'onDestroy';
    const method = () => host[name]?.(...args);
    const attempt = (run: () => void) => {
      try {
        run();
      } catch (error) {
        if (name === 'onInit') {
          throw error;
        }

        errors.push(error);
      }
    };

    if (!destroy) {
      attempt(method);
    }

    const ordered = destroy ? [...callbacks].reverse() : callbacks;

    for (const callback of ordered) {
      if (!destroy && host.scope.disposed) {
        break;
      }

      attempt(() => requireSynchronous(callback(...args), `Pixora ${name}() callbacks must be synchronous.`));
    }

    if (destroy) {
      attempt(method);
    }

    throwCollectedErrors(errors, `Pixora ${name}() callbacks failed.`);
  });
}

export function runPreparation(scene: Scene<unknown>, signal: AbortSignal): void | Promise<void> {
  const callbacks = getRegisteredHooks(scene.scope)?.onPrepare;

  if (!callbacks) {
    return scene.onPrepare?.(signal);
  }

  const method = withoutActiveScope(() => scene.onPrepare?.(signal));

  // A fully synchronous preparation can still commit in the same frame.
  const run = (start: number): void | Promise<void> => {
    for (let index = start; index < callbacks.length; index++) {
      signal.throwIfAborted();
      const callback = callbacks[index];
      const result = withoutActiveScope(() => callback(signal));

      if (result) {
        return Promise.resolve(result).then(() => run(index + 1));
      }
    }
  };

  return method ? Promise.resolve(method).then(() => run(0)) : run(0);
}
