import { Scene } from '../scenes/scene';

import { getConstruction } from './construction';
import { type Hooks, type HookName, registeredHooks, type HookScope } from './hook-dispatch';

type Prepare = (signal: AbortSignal) => void | Promise<void>;
type SyncHook<Args extends unknown[], Result> = ((...args: Args) => Result) &
  (Extract<Result, PromiseLike<unknown>> extends never ? unknown : never);

function register<Key extends HookName>(name: Key, callback: NonNullable<Hooks[Key]>[number], sceneOnly = false): void {
  const construction = getConstruction(`Pixora ${name}() requires an active object construction.`);
  const host = construction.object?.instance;

  if (!host) {
    throw new Error('Pixora lifecycle hooks require an active object construction after super().');
  }

  if (sceneOnly && !(host instanceof Scene)) {
    throw new Error(`Pixora ${name}() can only be registered on a scene.`);
  }

  if (typeof callback !== 'function') {
    throw new Error(`Pixora ${name}() requires a callback.`);
  }

  const scope: HookScope = construction.scope;

  const hooks = (scope[registeredHooks] ??= {});
  const callbacks: NonNullable<Hooks[Key]>[number][] = (hooks[name] ??= []);

  callbacks.push(callback);
}

/**
 * Registers synchronous work after inputs connect and before declared effects start.
 * Register during construction after `super()` or in functional setup. Callbacks run in
 * registration order after the class method. The same registration context applies to the other hooks.
 * @throws If registration is outside construction or the callback returns a promise.
 */
export function onInit<Result>(callback: SyncHook<[], Result>): void {
  register('onInit', callback);
}

/**
 * Registers synchronous work after the object's tweens and class update method on active frames.
 * @param callback - Receives the PixiJS ticker delta in milliseconds.
 * @throws If registered outside construction, or on dispatch if the callback returns a promise.
 */
export function onUpdate<Result>(callback: SyncHook<[dt: number], Result>): void {
  register('onUpdate', callback);
}

/**
 * Registers synchronous teardown after an initialized object's children are destroyed.
 * Callbacks run in reverse registration order, before the class method and scope disposal.
 * @throws If registered outside construction, or on teardown if the callback returns a promise.
 */
export function onDestroy<Result>(callback: SyncHook<[], Result>): void {
  register('onDestroy', callback);
}

/**
 * Registers offstage scene preparation after the class method. Callbacks run in registration
 * order, awaiting each promise before the next. Disposal aborts the signal.
 * @throws If registered outside scene construction.
 */
export function onPrepare(callback: Prepare): void {
  register('onPrepare', callback, true);
}

/**
 * Registers synchronous work after the scene enters and the stack has been published.
 * @throws If registered outside scene construction, or on dispatch if the callback returns a promise.
 */
export function onEnter<Result>(callback: SyncHook<[], Result>): void {
  register('onEnter', callback, true);
}

/**
 * Registers synchronous work after an entered scene leaves and before it is destroyed.
 * @throws If registered outside scene construction, or on dispatch if the callback returns a promise.
 */
export function onExit<Result>(callback: SyncHook<[], Result>): void {
  register('onExit', callback, true);
}

/**
 * Registers synchronous work when a modal first blocks the scene's updates.
 * @throws If registered outside scene construction, or on dispatch if the callback returns a promise.
 */
export function onPause<Result>(callback: SyncHook<[], Result>): void {
  register('onPause', callback, true);
}

/**
 * Registers synchronous work when the scene can update again after a modal is removed.
 * @throws If registered outside scene construction, or on dispatch if the callback returns a promise.
 */
export function onResume<Result>(callback: SyncHook<[], Result>): void {
  register('onResume', callback, true);
}
