export { batch, computed, signal, untracked, type ReadonlySignal, type Signal } from '@preact/signals-core';

export { effect } from './reactive/effect.js';
export { Scope } from './reactive/scope.js';

export const version = '0.7.0';

export { DestroyRef } from './di/destroy-ref.js';
export { createInjector, inject, InjectionToken, Injector, runInInjectionContext } from './di/injector.js';
export type { Provider, Type } from './di/injector.js';
export { GameObject, type GameObjectDisplay } from './objects/game-object.js';
export { input, type InputSignal } from './objects/input.js';
export { ContainerObject, GraphicsObject, SpriteObject, TextObject } from './objects/pixi-objects.js';
