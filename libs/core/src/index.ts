import { version as packageVersion } from '../package.json';

export { batch, computed, signal, untracked, type ReadonlySignal, type Signal } from '@preact/signals-core';

export { effect } from './reactive/effect';
export { Scope } from './reactive/scope';

export const version: string = packageVersion;

export { DestroyRef } from './di/destroy-ref';
export { createInjector, inject, InjectionToken, Injector, runInInjectionContext } from './di/injector';
export type { Provider, Type } from './di/injector';
export { defineObject, type FunctionalObject } from './objects/define-object';
export { onDestroy, onEnter, onExit, onInit, onPause, onPrepare, onResume, onUpdate } from './objects/lifecycle';
export { GameObject, type GameObjectDisplay } from './objects/game-object';
export { input, type InputSignal } from './objects/input';
export { ContainerObject, GraphicsObject, SpriteObject, TextObject } from './objects/pixi-objects';

export { AppTicker, createApp, type App, type AppOptions } from './app/create-app';
export type { AppRendererOptions } from './app/pixi-application';
export { Viewport, type ViewportOptions, type ViewportSize } from './app/viewport';
export { defineScene } from './scenes/define-scene';
export { SceneManager } from './scenes/scene-manager';
export { Scene } from './scenes/scene';

export { createEventBus, EventBus } from './events/create-event-bus';
export { Input } from './input/input-runtime';
export type { DeviceMotion, MotionPermission } from './input/device-motion';
export type { Keyboard } from './input/keyboard';
export type { Gesture, TouchGestures } from './input/touch-gestures';
export { injectPointer, type PointerDrag, type PointerInteraction, type PointerSample } from './input/inject-pointer';
export { VirtualGamepad, type GamepadButton, type JoystickDirection } from './input/virtual-gamepad';

export { tween, type Tween, type TweenEasing, type TweenStep } from './animation/tween';
export { asset, AssetRegistry, type AssetManifest } from './assets/asset-registry';

export { Layout } from './layout/layout-runtime';
export type {
  LayoutAlignment,
  LayoutItem,
  LayoutItemOptions,
  LayoutPadding,
  LayoutRect,
  LayoutRoot,
  LayoutRootOptions,
  LayoutSize,
} from './layout/layout-types';
export { Button, type ButtonState } from './ui/button';
export { Label } from './ui/label';
export { Panel } from './ui/panel';

// PixiJS's own exports are re-exported unchanged. Pixora's exports are listed above.
export * from 'pixi.js';
