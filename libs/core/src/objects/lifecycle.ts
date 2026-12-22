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

/** Registers work after inputs connect and before declared effects start. */
export function onInit<Result>(callback: SyncHook<[], Result>): void {
  register('onInit', callback);
}

/** Registers work on each active frame, after the object's tweens advance. */
export function onUpdate<Result>(callback: SyncHook<[dt: number], Result>): void {
  register('onUpdate', callback);
}

/** Registers teardown for an initialized object, after its children are destroyed. */
export function onDestroy<Result>(callback: SyncHook<[], Result>): void {
  register('onDestroy', callback);
}

/** Registers offstage scene preparation with the transition's abort signal. */
export function onPrepare(callback: Prepare): void {
  register('onPrepare', callback, true);
}

/** Registers work when a scene enters the stack. */
export function onEnter<Result>(callback: SyncHook<[], Result>): void {
  register('onEnter', callback, true);
}

/** Registers work after an entered scene leaves the stack. */
export function onExit<Result>(callback: SyncHook<[], Result>): void {
  register('onExit', callback, true);
}

/** Registers work when a modal first blocks a scene's updates. */
export function onPause<Result>(callback: SyncHook<[], Result>): void {
  register('onPause', callback, true);
}

/** Registers work when a scene can update again. */
export function onResume<Result>(callback: SyncHook<[], Result>): void {
  register('onResume', callback, true);
}
