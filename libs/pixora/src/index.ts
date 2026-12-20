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

export { AppTicker, createApp, type App, type AppOptions } from './app/create-app.js';
export type { AppRendererOptions } from './app/pixi-application.js';
export { Viewport, type ViewportOptions, type ViewportSize } from './app/viewport.js';
export { SceneManager } from './scenes/scene-manager.js';
export { Scene } from './scenes/scene.js';

export { createEventBus, EventBus } from './events/create-event-bus.js';
export { Input } from './input/input-runtime.js';
export type { DeviceMotion, MotionPermission } from './input/device-motion.js';
export type { Keyboard } from './input/keyboard.js';
export type { Gesture, TouchGestures } from './input/touch-gestures.js';
export {
  injectPointer,
  type PointerDrag,
  type PointerInteraction,
  type PointerSample,
} from './input/inject-pointer.js';
export { VirtualGamepad, type GamepadButton, type JoystickDirection } from './input/virtual-gamepad.js';

export { tween, type Tween, type TweenEasing, type TweenStep } from './animation/tween.js';
export { asset, AssetRegistry, type AssetManifest } from './assets/asset-registry.js';
